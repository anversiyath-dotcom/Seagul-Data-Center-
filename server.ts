import express from "express";
import path from "path";
import fs from "fs";
import fsPromises from "fs/promises";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI, Type, ThinkingLevel } from "@google/genai";

async function startServer() {
  const app = express();
  const PORT = 3000;

  // Increase payload limit for passport image base64 uploads
  app.use(express.json({ limit: "25mb" }));

  // Helper to initialize GenAI client lazy with server-side environment key
  const getAI = () => {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      const configErr: any = new Error(
        "Gemini API key is not configured on the server. Please check GEMINI_API_KEY in Settings > Secrets."
      );
      configErr.statusCode = 500;
      throw configErr;
    }
    return new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
  };

  // Helper to extract base64 payload and reliably detect MIME type (handles empty browser file.type or PDFs)
  const extractBase64AndMime = (
    imageStr: string,
    providedMime?: string
  ): { cleanBase64: string; finalMimeType: string } => {
    const dataUrlMatch = imageStr.match(/^data:([^;]+);base64,/i);
    const detectedMime = dataUrlMatch?.[1]?.trim().toLowerCase() || "";
    let finalMimeType =
      detectedMime && detectedMime !== "application/octet-stream"
        ? detectedMime
        : (providedMime || "").trim().toLowerCase();

    const cleanBase64 = imageStr.replace(/^data:[^;]+;base64,/i, "").trim();

    if (!finalMimeType || finalMimeType === "application/octet-stream") {
      if (cleanBase64.startsWith("JVBERi0")) finalMimeType = "application/pdf";
      else if (cleanBase64.startsWith("iVBORw0KGgo")) finalMimeType = "image/png";
      else if (cleanBase64.startsWith("UklGR")) finalMimeType = "image/webp";
      else finalMimeType = "image/jpeg";
    }
    if (finalMimeType === "image/jpg") finalMimeType = "image/jpeg";

    return { cleanBase64, finalMimeType };
  };

  // Helper to safely parse JSON returned by Gemini (strips markdown fences if present)
  const safeParseModelJson = (rawText?: string): any => {
    const text = (rawText || "").trim();
    if (!text) return {};
    const stripped = text
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```$/i, "")
      .trim();
    try {
      return JSON.parse(stripped);
    } catch {
      const firstBrace = stripped.indexOf("{");
      const lastBrace = stripped.lastIndexOf("}");
      if (firstBrace !== -1 && lastBrace > firstBrace) {
        return JSON.parse(stripped.slice(firstBrace, lastBrace + 1));
      }
      throw new Error("AI returned an unreadable format. Please try uploading a clearer document image.");
    }
  };

  // Helper to format Gemini upstream errors clearly for the frontend
  const classifyGeminiError = (
    error: any,
    fallbackMessage: string,
    hasDocument: boolean = true
  ) => {
    let rawMsg = String(error?.message || error || "");
    // Unwrap JSON error payloads thrown by @google/genai SDK
    if (rawMsg.trim().startsWith("{")) {
      try {
        const parsed = JSON.parse(rawMsg);
        if (parsed?.error?.message) {
          rawMsg = parsed.error.message;
        }
      } catch {
        // keep rawMsg
      }
    }

    const errStr = `${rawMsg} ${String(error || "")}`;
    const status = error?.status || error?.statusCode;
    const isQuota =
      status === 429 ||
      errStr.includes("429") ||
      errStr.includes("RESOURCE_EXHAUSTED") ||
      errStr.toLowerCase().includes("quota");
    const isUnavailable =
      status === 503 ||
      errStr.includes("503") ||
      errStr.includes("UNAVAILABLE") ||
      errStr.toLowerCase().includes("high demand") ||
      errStr.toLowerCase().includes("overloaded");
    const isAuthError =
      status === 401 ||
      status === 403 ||
      errStr.includes("PERMISSION_DENIED") ||
      errStr.includes("API_KEY_INVALID") ||
      errStr.includes("API key not valid");

    if (isQuota) {
      return {
        statusCode: 429,
        isQuotaExceeded: true,
        message: hasDocument
          ? "AI API rate limit / quota reached. Document attached! Please retry shortly or verify billing/quota in Settings > Secrets."
          : "AI API rate limit / quota reached. Please retry shortly or verify on ICP portal directly.",
      };
    }
    if (isUnavailable) {
      return {
        statusCode: 503,
        isQuotaExceeded: false,
        message: hasDocument
          ? "AI service is temporarily busy (high demand). Your document is attached — please click Extract / Re-scan AI in a few seconds, or fill details manually."
          : "AI service is temporarily busy (high demand). Please retry verification in a few seconds.",
      };
    }
    if (isAuthError) {
      return {
        statusCode: 403,
        isQuotaExceeded: false,
        message:
          "Gemini API key is invalid or lacks permission. Please verify GEMINI_API_KEY in Settings > Secrets.",
      };
    }
    return {
      statusCode: 500,
      isQuotaExceeded: false,
      message: rawMsg || fallbackMessage,
    };
  };

  // Helper to run GenAI generation with active supported models and exponential backoff
  const generateWithFallback = async (ai: GoogleGenAI, requestConfig: any) => {
    const models = ["gemini-4-hydrogen", "gemini-3.5-flash-lite"];
    let lastError: any = null;

    for (const model of models) {
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const response = await ai.models.generateContent({
            ...requestConfig,
            model,
          });
          return response;
        } catch (err: any) {
          lastError = err;
          const errStr = String(err?.message || err);
          const isRetryable =
            errStr.includes("429") ||
            errStr.includes("503") ||
            errStr.includes("500") ||
            errStr.includes("502") ||
            errStr.includes("504") ||
            errStr.includes("UNAVAILABLE") ||
            errStr.includes("high demand") ||
            errStr.includes("overloaded") ||
            errStr.includes("RESOURCE_EXHAUSTED") ||
            errStr.toLowerCase().includes("quota") ||
            errStr.includes("404") ||
            errStr.includes("NOT_FOUND");

          console.warn(`Model ${model} attempt ${attempt + 1} failed (${errStr}).`);
          if (!isRetryable) {
            throw err;
          }
          // Don't retry same model on 404 NOT_FOUND; move to next model immediately
          if (errStr.includes("404") || errStr.includes("NOT_FOUND")) {
            break;
          }
          await new Promise((r) => setTimeout(r, attempt === 0 ? 500 : 250));
        }
      }
    }

    throw lastError || new Error("AI service unavailable across configured models.");
  };

  // Helper to normalize any GitHub URL or direct link to a raw download URL
  const normalizeGitHubUrl = (url: string): string => {
    if (!url) return "";
    let cleaned = url.trim();

    // Clean surrounding quotes, markdown brackets or angle brackets
    cleaned = cleaned.replace(/^[<"'\s]+|[>"'\s]+$/g, "");
    const mdMatch = cleaned.match(/\((https?:\/\/[^\s)]+)\)/);
    if (mdMatch) cleaned = mdMatch[1];

    // Already a raw GitHub URL? Keep it
    if (cleaned.startsWith("https://raw.githubusercontent.com/")) {
      return cleaned;
    }

    // Pattern: https://github.com/:owner/:repo/blob/:branch/:path
    const blobMatch = cleaned.match(/^https?:\/\/github\.com\/([^/]+)\/([^/]+)\/blob\/(?:refs\/heads\/)?([^/]+)\/(.+)$/i);
    if (blobMatch) {
      const [, owner, repo, branch, filePath] = blobMatch;
      const cleanPath = filePath.split("?")[0];
      return `https://raw.githubusercontent.com/${owner}/${repo}/${branch}/${cleanPath}`;
    }

    // Pattern: https://github.com/:owner/:repo/raw/:branch/:path
    const rawMatch = cleaned.match(/^https?:\/\/github\.com\/([^/]+)\/([^/]+)\/raw\/(?:refs\/heads\/)?([^/]+)\/(.+)$/i);
    if (rawMatch) {
      const [, owner, repo, branch, filePath] = rawMatch;
      const cleanPath = filePath.split("?")[0];
      return `https://raw.githubusercontent.com/${owner}/${repo}/${branch}/${cleanPath}`;
    }

    // Pattern: https://github.com/:owner/:repo/tree/:branch/:path
    const treeMatch = cleaned.match(/^https?:\/\/github\.com\/([^/]+)\/([^/]+)\/tree\/(?:refs\/heads\/)?([^/]+)\/(.+)$/i);
    if (treeMatch) {
      const [, owner, repo, branch, filePath] = treeMatch;
      const cleanPath = filePath.split("?")[0];
      return `https://raw.githubusercontent.com/${owner}/${repo}/${branch}/${cleanPath}`;
    }

    // If github.com URL with ?raw=true
    if (cleaned.includes("github.com") && cleaned.includes("?raw=true")) {
      cleaned = cleaned.replace("/blob/", "/");
      cleaned = cleaned.replace("https://github.com/", "https://raw.githubusercontent.com/");
      cleaned = cleaned.replace("http://github.com/", "https://raw.githubusercontent.com/");
      cleaned = cleaned.split("?")[0];
    }

    return cleaned;
  };

  // Helper to download an image from a GitHub link or public URL safely
  const fetchImageFromUrl = async (url: string): Promise<{ cleanBase64: string; mimeType: string; dataUrl: string }> => {
    let targetUrl = normalizeGitHubUrl(url);
    console.log(`[Server Image Fetch] Downloading document from: ${targetUrl}`);

    let res = await fetch(targetUrl, {
      redirect: "follow",
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        "Accept": "image/avif,image/webp,image/apng,image/svg+xml,image/*,application/pdf,*/*;q=0.8",
      },
    });

    if (!res.ok) {
      throw new Error(`Failed to download image from GitHub link (HTTP ${res.status}: ${res.statusText})`);
    }

    let contentType = res.headers.get("content-type") || "";

    // If GitHub returned an HTML page (e.g. viewer page), extract the raw URL from the HTML and re-fetch
    if (contentType.includes("text/html")) {
      const htmlText = await res.text();
      let extractedRawUrl: string | null = null;

      // Check for rawBlobUrl JSON field in GitHub page
      const rawBlobMatch = htmlText.match(/"rawBlobUrl"\s*:\s*"([^"]+)"/);
      if (rawBlobMatch && rawBlobMatch[1]) {
        extractedRawUrl = rawBlobMatch[1].replace(/\\u0026/g, "&");
      }

      // Check for raw.githubusercontent.com link in HTML
      if (!extractedRawUrl) {
        const rawContentMatch = htmlText.match(/href="([^"]*raw\.githubusercontent\.com\/[^"]+)"/);
        if (rawContentMatch && rawContentMatch[1]) {
          extractedRawUrl = rawContentMatch[1];
        }
      }

      // Check for /owner/repo/raw/... link in HTML
      if (!extractedRawUrl) {
        const rawLinkMatch = htmlText.match(/href="(\/[^"\/]+\/[^"\/]+\/raw\/[^"]+)"/);
        if (rawLinkMatch && rawLinkMatch[1]) {
          extractedRawUrl = `https://github.com${rawLinkMatch[1]}`;
        }
      }

      // Check for og:image meta tag
      if (!extractedRawUrl) {
        const ogImageMatch = htmlText.match(/<meta\s+property="og:image"\s+content="([^"]+)"/i);
        if (ogImageMatch && ogImageMatch[1] && !ogImageMatch[1].includes("opengraph.githubassets.com")) {
          extractedRawUrl = ogImageMatch[1];
        }
      }

      if (extractedRawUrl) {
        console.log(`[Server Image Fetch] Resolved raw image URL from GitHub page: ${extractedRawUrl}`);
        res = await fetch(extractedRawUrl, {
          redirect: "follow",
          headers: {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
            "Accept": "image/avif,image/webp,image/apng,image/svg+xml,image/*,application/pdf,*/*;q=0.8",
          },
        });

        if (!res.ok) {
          throw new Error(`Failed to download raw image resolved from GitHub HTML (HTTP ${res.status})`);
        }
        contentType = res.headers.get("content-type") || "";
      } else {
        throw new Error("The GitHub URL points to a web page rather than a public image. Please ensure the repository is public and use a direct image link.");
      }
    }

    const arrayBuffer = await res.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const cleanBase64 = buffer.toString("base64");

    let mimeType = "image/jpeg";
    if (contentType.startsWith("image/") || contentType.includes("pdf")) {
      mimeType = contentType.split(";")[0].trim();
    } else {
      const lower = targetUrl.toLowerCase();
      if (lower.endsWith(".png")) mimeType = "image/png";
      else if (lower.endsWith(".webp")) mimeType = "image/webp";
      else if (lower.endsWith(".pdf")) mimeType = "application/pdf";
      else mimeType = "image/jpeg";
    }

    const dataUrl = `data:${mimeType};base64,${cleanBase64}`;
    return { cleanBase64, mimeType, dataUrl };
  };

  const MONTH_MAP_SERVER: Record<string, string> = {
    JAN: '01', FEB: '02', MAR: '03', APR: '04', MAY: '05', JUN: '06',
    JUL: '07', AUG: '08', SEP: '09', OCT: '10', NOV: '11', DEC: '12',
    JANUARY: '01', FEBRUARY: '02', MARCH: '03', APRIL: '04', JUNE: '06',
    JULY: '07', AUGUST: '08', SEPTEMBER: '09', OCTOBER: '10', NOVEMBER: '11', DECEMBER: '12'
  };

  const normalizeToFullDateServer = (raw?: string | null, isDob: boolean = false): string => {
    if (!raw || typeof raw !== 'string') return '';
    const trimmed = raw.trim();
    if (!trimmed || trimmed === 'N/A' || trimmed === 'Pending' || trimmed === 'undefined' || trimmed === 'null') {
      return trimmed === 'N/A' ? 'N/A' : '';
    }

    const currentYear = new Date().getFullYear();
    const currentYY = currentYear % 100;

    // 1. Standard DD/MM/YYYY
    const standardMatch = trimmed.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (standardMatch) {
      const d = standardMatch[1].padStart(2, '0');
      const m = standardMatch[2].padStart(2, '0');
      const y = standardMatch[3];
      return `${d}/${m}/${y}`;
    }

    // 2. DD/MM/YY (2-digit year)
    const dmyTwoMatch = trimmed.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2})$/);
    if (dmyTwoMatch) {
      const d = dmyTwoMatch[1].padStart(2, '0');
      const m = dmyTwoMatch[2].padStart(2, '0');
      const yy = parseInt(dmyTwoMatch[3], 10);
      const fullYear = isDob ? (yy > currentYY ? 1900 + yy : 2000 + yy) : (yy > 70 ? 1900 + yy : 2000 + yy);
      return `${d}/${m}/${fullYear}`;
    }

    // 3. ISO YYYY-MM-DD or YYYY/MM/DD
    const isoMatch = trimmed.match(/^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})/);
    if (isoMatch) {
      const y = isoMatch[1];
      const m = isoMatch[2].padStart(2, '0');
      const d = isoMatch[3].padStart(2, '0');
      return `${d}/${m}/${y}`;
    }

    // 4. DD-MM-YYYY or DD.MM.YYYY
    const dotDashMatch = trimmed.match(/^(\d{1,2})[-\.](\d{1,2})[-\.](\d{4})$/);
    if (dotDashMatch) {
      const d = dotDashMatch[1].padStart(2, '0');
      const m = dotDashMatch[2].padStart(2, '0');
      const y = dotDashMatch[3];
      return `${d}/${m}/${y}`;
    }

    // 5. DD-MM-YY or DD.MM.YY
    const dotDashTwoMatch = trimmed.match(/^(\d{1,2})[-\.](\d{1,2})[-\.](\d{2})$/);
    if (dotDashTwoMatch) {
      const d = dotDashTwoMatch[1].padStart(2, '0');
      const m = dotDashTwoMatch[2].padStart(2, '0');
      const yy = parseInt(dotDashTwoMatch[3], 10);
      const fullYear = isDob ? (yy > currentYY ? 1900 + yy : 2000 + yy) : (yy > 70 ? 1900 + yy : 2000 + yy);
      return `${d}/${m}/${fullYear}`;
    }

    // 6. Airline ticket format: e.g. "25AUG", "25 AUG", "25-AUG", "25AUG26", "25AUG2026", "25-AUG-26", "25-AUG-2026"
    const airTicketMatch = trimmed.match(/^(\d{1,2})[\s\-\.]*([A-Za-z]{3,9})(?:[\s\-\.]*(\d{2,4}))?$/);
    if (airTicketMatch) {
      const d = airTicketMatch[1].padStart(2, '0');
      const monStr = airTicketMatch[2].toUpperCase();
      const m = MONTH_MAP_SERVER[monStr] || MONTH_MAP_SERVER[monStr.substring(0, 3)] || '01';
      let y = currentYear;
      if (airTicketMatch[3]) {
        const yStr = airTicketMatch[3];
        if (yStr.length === 2) {
          const yy = parseInt(yStr, 10);
          y = isDob ? (yy > currentYY ? 1900 + yy : 2000 + yy) : (yy > 70 ? 1900 + yy : 2000 + yy);
        } else {
          y = parseInt(yStr, 10);
        }
      }
      return `${d}/${m}/${y}`;
    }

    // 7. Month first format: "AUG 25", "AUG 25 2026", "Aug 25, 2026"
    const monFirstMatch = trimmed.match(/^([A-Za-z]{3,9})[\s\-\.]+(\d{1,2})(?:[,\s\-\.]+(\d{2,4}))?$/);
    if (monFirstMatch) {
      const monStr = monFirstMatch[1].toUpperCase();
      const m = MONTH_MAP_SERVER[monStr] || MONTH_MAP_SERVER[monStr.substring(0, 3)] || '01';
      const d = monFirstMatch[2].padStart(2, '0');
      let y = currentYear;
      if (monFirstMatch[3]) {
        const yStr = monFirstMatch[3];
        if (yStr.length === 2) {
          const yy = parseInt(yStr, 10);
          y = isDob ? (yy > currentYY ? 1900 + yy : 2000 + yy) : (yy > 70 ? 1900 + yy : 2000 + yy);
        } else {
          y = parseInt(yStr, 10);
        }
      }
      return `${d}/${m}/${y}`;
    }

    // 8. 6-digit MRZ YYMMDD e.g. "920815" or "350221"
    if (/^\d{6}$/.test(trimmed)) {
      const yy = parseInt(trimmed.substring(0, 2), 10);
      const m = trimmed.substring(2, 4);
      const d = trimmed.substring(4, 6);
      const fullYear = isDob ? (yy > currentYY ? 1900 + yy : 2000 + yy) : 2000 + yy;
      return `${d}/${m}/${fullYear}`;
    }

    // 9. Partial day/month only: "25/08" or "25-08" -> append currentYear
    const dmMatch = trimmed.match(/^(\d{1,2})[-\/.](\d{1,2})$/);
    if (dmMatch) {
      const d = dmMatch[1].padStart(2, '0');
      const m = dmMatch[2].padStart(2, '0');
      return `${d}/${m}/${currentYear}`;
    }

    const parsed = Date.parse(trimmed);
    if (!isNaN(parsed)) {
      const dt = new Date(parsed);
      const d = String(dt.getDate()).padStart(2, '0');
      const m = String(dt.getMonth() + 1).padStart(2, '0');
      const y = dt.getFullYear();
      return `${d}/${m}/${y}`;
    }

    return trimmed;
  };

  // API Route to parse passport image or visa document
  app.post("/api/parse-passport", async (req, res) => {
    let resolvedDataUrl = "";
    try {
      const { image, mimeType, imageUrl } = req.body;
      if (!image && !imageUrl) {
        return res.status(400).json({ error: "No image data or GitHub link provided" });
      }

      let cleanBase64 = "";
      let finalMimeType = mimeType || "image/jpeg";

      if (imageUrl) {
        const fetched = await fetchImageFromUrl(imageUrl);
        cleanBase64 = fetched.cleanBase64;
        finalMimeType = fetched.mimeType;
        resolvedDataUrl = fetched.dataUrl;
      } else if (image) {
        const extracted = extractBase64AndMime(image, mimeType);
        cleanBase64 = extracted.cleanBase64;
        finalMimeType = extracted.finalMimeType;
        resolvedDataUrl = image.startsWith("data:") ? image : `data:${finalMimeType};base64,${cleanBase64}`;
      }

      const ai = getAI();
      const prompt = `You are an expert immigration document OCR scanner and AI processor specialized in UAE Visas, Entry Permits, E-Visas, Extension Approvals, Passports, and Emirates IDs.
Analyze the attached document/image carefully and extract all travel and visa details accurately.

CRITICAL INSTRUCTION FOR ALL DATES (FULL DATE REQUIRED):
- Every single date ("expiryDate", "passportExpiry", "entryDate", "dateOfBirth") MUST be returned as a complete full date strictly formatted as DD/MM/YYYY with a 4-digit year (e.g. 08/08/2025, 21/02/2035, 15/08/1992).
- NEVER return a 2-digit year (e.g. convert "35" to "2035", "92" to "1992").
- Prioritize extracting the VISA VALIDITY EXPIRY DATE into "expiryDate" (formatted DD/MM/YYYY). Look for text like "Valid Until", "Expiry Date", "Permit Expiry", "Visa Validity", "Exit Before", "Last Date of Stay", or "Valid To".
- If Entry Date and Visa Duration (e.g. 60 Days, 30 Days) are visible, calculate or confirm the Visa Expiry Date = Entry Date + Duration.
- Extract Passport Expiry Date into "passportExpiry" ONLY if clearly present on a passport page; otherwise leave it blank.

Extraction Rules:
1. Extract Surname / Last Name into "lastName" in ALL CAPS.
2. Extract Given Names / First Name into "firstName" in ALL CAPS.
3. Extract Passport Number into "passportNo" in ALL CAPS (e.g. N1234567, P0220820).
4. Extract Visa Validity Expiry Date into "expiryDate" strictly formatted as DD/MM/YYYY with 4-digit year (e.g. 08/08/2025).
5. Extract Entry Date into "entryDate" formatted strictly as DD/MM/YYYY with 4-digit year if visible (e.g. arrival stamp date or entry permit date).
6. Extract Passport Expiry Date into "passportExpiry" formatted strictly as DD/MM/YYYY with 4-digit year if visible.
7. Extract Nationality / Country of Citizenship into "nationality" in ALL CAPS (e.g. SRI LANKAN, INDIAN, PAKISTANI).
8. Extract Date of Birth into "dateOfBirth" formatted strictly as DD/MM/YYYY with 4-digit year (e.g. 15/08/1992).
9. Extract UAE Unified Number / UID Number / UDB Number into "unifiedNumber" if present (e.g. 123456789 or 9-digit number).
10. Extract ICP Application No / Visa File Number / Entry Permit No into "icpFileNo" if present (e.g. 201/2025/1/1234567).
11. Extract Visa Category into "visaCategory" if visible (e.g. 60 Days (P), 30 Days (P), Umrah Visa).
12. Extract Visa Processing Country / Destination into "destinationCountry" if visible e.g. "United Arab Emirates (UAE)", "Saudi Arabia", "Qatar".
13. Extract Visa Status into "status" if visible (e.g. In Process, Posted, Documents Required, Approved, Extended, Used).

Format all dates strictly as DD/MM/YYYY. If any field is not visible or unreadable, return an empty string for that field.`;

      const response = await generateWithFallback(ai, {
        contents: {
          parts: [
            {
              inlineData: {
                data: cleanBase64,
                mimeType: finalMimeType,
              },
            },
            {
              text: prompt,
            },
          ],
        },
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              lastName: { type: Type.STRING, description: "Surname / Last Name in UPPERCASE" },
              firstName: { type: Type.STRING, description: "Given Names / First Name in UPPERCASE" },
              passportNo: { type: Type.STRING, description: "Passport Number in UPPERCASE" },
              passportExpiry: { type: Type.STRING, description: "Passport Expiry Date in full DD/MM/YYYY format with 4-digit year" },
              nationality: { type: Type.STRING, description: "Country of Citizenship in UPPERCASE" },
              destinationCountry: { type: Type.STRING, description: "Destination / Visa Processing Country" },
              dateOfBirth: { type: Type.STRING, description: "Date of Birth in full DD/MM/YYYY format with 4-digit year" },
              unifiedNumber: { type: Type.STRING, description: "UAE Unified Number / UID / UDB Number" },
              icpFileNo: { type: Type.STRING, description: "ICP Visa File / Application Number" },
              entryDate: { type: Type.STRING, description: "Entry Date in full DD/MM/YYYY format with 4-digit year" },
              expiryDate: { type: Type.STRING, description: "Visa Expiry Date in full DD/MM/YYYY format with 4-digit year" },
              visaCategory: { type: Type.STRING, description: "Visa duration or category" },
              status: { type: Type.STRING, description: "Visa status e.g. In Process, Posted, Documents Required, Approved, Extended, Used" },
            },
          },
        },
      });

      const parsedData = safeParseModelJson(response.text);

      // Ensure full dates with 4-digit year across all extracted date fields
      if (parsedData.expiryDate) parsedData.expiryDate = normalizeToFullDateServer(parsedData.expiryDate);
      if (parsedData.passportExpiry) parsedData.passportExpiry = normalizeToFullDateServer(parsedData.passportExpiry);
      if (parsedData.entryDate) parsedData.entryDate = normalizeToFullDateServer(parsedData.entryDate);
      if (parsedData.dateOfBirth) parsedData.dateOfBirth = normalizeToFullDateServer(parsedData.dateOfBirth, true);

      res.json({
        success: true,
        data: parsedData,
        imageAttachment: resolvedDataUrl || undefined,
      });
    } catch (error: any) {
      console.error("Passport Parsing Error:", error);
      const classified = classifyGeminiError(error, "Failed to process passport document image");
      res.status(classified.statusCode).json({
        success: false,
        isQuotaExceeded: classified.isQuotaExceeded,
        imageAttachment: resolvedDataUrl || undefined,
        error: classified.message,
      });
    }
  });

  // API Route to parse multiple applicants from a group passport/visa document, sheet, or multi-page PDF
  app.post("/api/parse-group-visas", async (req, res) => {
    let resolvedDataUrl = "";
    try {
      const { image, mimeType, imageUrl } = req.body;
      if (!image && !imageUrl) {
        return res.status(400).json({ error: "No image data or document link provided" });
      }

      let cleanBase64 = "";
      let finalMimeType = mimeType || "image/jpeg";

      if (imageUrl) {
        const fetched = await fetchImageFromUrl(imageUrl);
        cleanBase64 = fetched.cleanBase64;
        finalMimeType = fetched.mimeType;
        resolvedDataUrl = fetched.dataUrl;
      } else if (image) {
        const extracted = extractBase64AndMime(image, mimeType);
        cleanBase64 = extracted.cleanBase64;
        finalMimeType = extracted.finalMimeType;
        resolvedDataUrl = image.startsWith("data:") ? image : `data:${finalMimeType};base64,${cleanBase64}`;
      }

      const ai = getAI();
      const prompt = `You are an expert immigration document OCR scanner and travel agency batch processor specialized in UAE Visas, Entry Permits, E-Visas, Group Passenger Manifests, and Passports.
Analyze the attached image or multi-page PDF carefully. It may contain ONE passport/visa OR MULTIPLE passports, e-visas, or passenger rows for a group visa application.

CRITICAL INSTRUCTIONS:
1. Extract EVERY distinct applicant/passenger found in the document into the "applicants" array (in order of appearance). If there is only 1 person, return an array with 1 object.
2. Every single date ("expiryDate", "passportExpiry", "entryDate", "dateOfBirth") MUST be returned as a complete full date strictly formatted as DD/MM/YYYY with a 4-digit year (e.g. 08/08/2025, 21/02/2035, 15/08/1992). NEVER return a 2-digit year.
3. For each applicant, extract:
   - "lastName": Surname / Last Name in ALL CAPS
   - "firstName": Given Names / First Name in ALL CAPS
   - "passportNo": Passport Number in ALL CAPS (no spaces)
   - "passportExpiry": Passport Expiry Date in DD/MM/YYYY (if present on a passport page)
   - "nationality": Country of Citizenship in ALL CAPS (e.g. SRI LANKAN, INDIAN)
   - "dateOfBirth": Date of Birth in DD/MM/YYYY
   - "unifiedNumber": UAE Unified Number / UID / UDB if visible
   - "icpFileNo": ICP Application No / Entry Permit No / Visa File No if visible
   - "entryDate": Entry Date in DD/MM/YYYY if visible
   - "expiryDate": Visa Validity Expiry Date in DD/MM/YYYY if visible
   - "visaCategory": Visa category/duration if visible (e.g. 60 Days (P), 30 Days (P), Dubai Tour, Umrah Visa)
   - "destinationCountry": Destination country if visible (e.g. "United Arab Emirates (UAE)", "Saudi Arabia")
   - "status": Visa status if visible (e.g. In Process, Posted, Approved, Extended, Used)
4. Also fill "shared" with any group-wide details visible (e.g. "groupName" if a family/tour/company group title is shown, "destinationCountry", "visaCategory", "entryDate", "expiryDate", "status").
5. If a field is not visible or unreadable, return an empty string "" for that field.`;

      const response = await generateWithFallback(ai, {
        contents: {
          parts: [
            {
              inlineData: {
                data: cleanBase64,
                mimeType: finalMimeType,
              },
            },
            {
              text: prompt,
            },
          ],
        },
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              shared: {
                type: Type.OBJECT,
                properties: {
                  groupName: { type: Type.STRING, description: "Group or family title if visible" },
                  destinationCountry: { type: Type.STRING, description: "Shared destination country" },
                  visaCategory: { type: Type.STRING, description: "Shared visa category or duration" },
                  entryDate: { type: Type.STRING, description: "Shared entry date in DD/MM/YYYY" },
                  expiryDate: { type: Type.STRING, description: "Shared visa expiry date in DD/MM/YYYY" },
                  status: { type: Type.STRING, description: "Shared visa status" },
                },
              },
              applicants: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    lastName: { type: Type.STRING, description: "Surname / Last Name in UPPERCASE" },
                    firstName: { type: Type.STRING, description: "Given Names / First Name in UPPERCASE" },
                    passportNo: { type: Type.STRING, description: "Passport Number in UPPERCASE" },
                    passportExpiry: { type: Type.STRING, description: "Passport Expiry Date in DD/MM/YYYY" },
                    nationality: { type: Type.STRING, description: "Nationality in UPPERCASE" },
                    dateOfBirth: { type: Type.STRING, description: "Date of Birth in DD/MM/YYYY" },
                    unifiedNumber: { type: Type.STRING, description: "UAE Unified Number / UID" },
                    icpFileNo: { type: Type.STRING, description: "ICP Visa File / Application Number" },
                    entryDate: { type: Type.STRING, description: "Entry Date in DD/MM/YYYY" },
                    expiryDate: { type: Type.STRING, description: "Visa Expiry Date in DD/MM/YYYY" },
                    visaCategory: { type: Type.STRING, description: "Visa category or duration" },
                    destinationCountry: { type: Type.STRING, description: "Destination country" },
                    status: { type: Type.STRING, description: "Visa status" },
                  },
                },
              },
            },
            required: ["applicants"],
          },
        },
      });

      const parsedData = safeParseModelJson(response.text);
      const rawShared = parsedData?.shared && typeof parsedData.shared === "object" ? parsedData.shared : {};
      const shared = {
        ...rawShared,
        entryDate: rawShared.entryDate ? normalizeToFullDateServer(rawShared.entryDate) : "",
        expiryDate: rawShared.expiryDate ? normalizeToFullDateServer(rawShared.expiryDate) : "",
      };

      const rawApplicants = Array.isArray(parsedData?.applicants) ? parsedData.applicants : [];
      const applicants = rawApplicants
        .map((a: any) => ({
          lastName: a?.lastName ? String(a.lastName).trim().toUpperCase() : "",
          firstName: a?.firstName ? String(a.firstName).trim().toUpperCase() : "",
          passportNo: a?.passportNo ? String(a.passportNo).trim().toUpperCase().replace(/\s+/g, "") : "",
          passportExpiry: a?.passportExpiry ? normalizeToFullDateServer(a.passportExpiry) : "",
          nationality: a?.nationality ? String(a.nationality).trim().toUpperCase() : "",
          dateOfBirth: a?.dateOfBirth ? normalizeToFullDateServer(a.dateOfBirth, true) : "",
          unifiedNumber: a?.unifiedNumber ? String(a.unifiedNumber).trim() : "",
          icpFileNo: a?.icpFileNo ? String(a.icpFileNo).trim() : "",
          entryDate: a?.entryDate ? normalizeToFullDateServer(a.entryDate) : "",
          expiryDate: a?.expiryDate ? normalizeToFullDateServer(a.expiryDate) : "",
          visaCategory: a?.visaCategory ? String(a.visaCategory).trim() : "",
          destinationCountry: a?.destinationCountry ? String(a.destinationCountry).trim() : "",
          status: a?.status ? String(a.status).trim() : "",
        }))
        .filter(
          (a: any) =>
            a.lastName ||
            a.firstName ||
            a.passportNo ||
            a.unifiedNumber ||
            a.icpFileNo
        );

      res.json({
        success: true,
        shared,
        applicants,
        imageAttachment: resolvedDataUrl || undefined,
      });
    } catch (error: any) {
      console.error("Group Visa Parsing Error:", error);
      const classified = classifyGeminiError(error, "Failed to process group visa document");
      res.status(classified.statusCode).json({
        success: false,
        isQuotaExceeded: classified.isQuotaExceeded,
        imageAttachment: resolvedDataUrl || undefined,
        error: classified.message,
      });
    }
  });

  // API Route to parse air ticket / e-ticket document
  app.post("/api/parse-ticket", async (req, res) => {
    let resolvedDataUrl = "";
    try {
      const { image, mimeType, imageUrl } = req.body;
      if (!image && !imageUrl) {
        return res.status(400).json({ error: "No image, document data, or GitHub link provided" });
      }

      let cleanBase64 = "";
      let finalMimeType = mimeType || "image/jpeg";

      if (imageUrl) {
        const fetched = await fetchImageFromUrl(imageUrl);
        cleanBase64 = fetched.cleanBase64;
        finalMimeType = fetched.mimeType;
        resolvedDataUrl = fetched.dataUrl;
      } else if (image) {
        const extracted = extractBase64AndMime(image, mimeType);
        cleanBase64 = extracted.cleanBase64;
        finalMimeType = extracted.finalMimeType;
        resolvedDataUrl = image.startsWith("data:") ? image : `data:${finalMimeType};base64,${cleanBase64}`;
      }

      const ai = getAI();
      const prompt = `You are an expert travel agent OCR and e-ticket document parser.
Analyze the attached air ticket, e-ticket receipt, PDF, or boarding pass image carefully and extract all flight reservation details.

CRITICAL INSTRUCTION FOR ALL DATES (FULL DATE REQUIRED):
- "flyDate" and "returnDate" MUST ALWAYS be returned as a complete full date strictly in DD/MM/YYYY format with a 4-digit year (e.g. "25/08/2026", "14/10/2026").
- Airline tickets, itineraries, and boarding passes frequently print dates with only day and month (e.g. "25AUG", "14OCT", "02SEP", "25/08") or with 2-digit years (e.g. "25AUG26", "25-AUG-26").
- You MUST ALWAYS infer and construct the full 4-digit year (use current/upcoming year 2026) and return the full date strictly formatted as DD/MM/YYYY (e.g. "25/08/2026").
- NEVER return partial dates like "25AUG", "25/08", or "25AUG26".

Extraction Rules:
1. Extract Ticket Number(s) as an array of strings e.g. ["1572134128637"] or ["0742134128901"]. If multiple passengers or tickets, list all ticket numbers found.
2. Extract PNR / Booking Reference into "pnr" in UPPERCASE e.g. "DCYMLG", "EY265".
3. Extract Primary Passenger / Traveler Full Name into "travelerName" in UPPERCASE e.g. "MRS ARUMAKSAYAKKARALAGE / RASIKA".
4. Extract Airline Name into "airline" e.g. "SriLankan Airlines", "Emirates", "Etihad Airways", "Flydubai", "Air Arabia", "Gulf Air".
5. Extract Flight Number into "flightNo" e.g. "UL 225", "EK 651".
6. Extract Departure Origin City/Airport into "departureLocation" e.g. "Colombo (CMB)", "Dubai (DXB)", "Abu Dhabi (AUH)".
7. Extract Arrival Destination City/Airport into "arrivalLocation" e.g. "Dubai (DXB)", "Doha (DOH)", "Male (MLE)".
8. Extract Departure/Fly Date into "flyDate" formatted strictly as full DD/MM/YYYY with 4-digit year e.g. "25/08/2026".
9. Extract Flight Departure Time into "departureTime" (e.g. "10:30 AM", "18:45") and Arrival Time into "arrivalTime" (e.g. "02:45 PM", "22:30").
10. If Round Trip, extract Return Flight Number into "returnFlightNo" (e.g. "UL 226"), Return Departure Time into "returnDepartureTime" (e.g. "14:20"), and Return Arrival Time into "returnArrivalTime" (e.g. "20:45").
11. Extract Return Date into "returnDate" formatted strictly as full DD/MM/YYYY with 4-digit year if round-trip; otherwise return "N/A".
12. Extract Trip Type into "tripType" as "One Way", "Round Trip", or "Multi-City".
13. Extract Cabin Class into "cabinClass" as "Economy", "Premium Economy", "Business", or "First".
14. Extract Baggage Allowance into "baggageAllowance" e.g. "30 Kg", "20 Kg", "2 PCs".
15. Extract Total Selling Price / Ticket Fare in numbers into "totalAmount" or "sellingPrice" e.g. 125000.
16. If visible, extract Airline Net Fare / Base Cost in numbers into "costPrice" e.g. 105000.
17. Extract Issuing Travel Agency / Supplier Name into "supplier" if visible e.g. "Mercy Travels", "AeroConnect Ltd".
18. Extract Reissue or Fare Category into "reissueCategory" e.g. "Standard Reissue", "Issued / Confirmed", "Original Issue".
19. Determine if this document is a Group Booking / Multi-passenger booking into "isGroupBooking" (boolean: set to true if multiple passengers or ticket numbers are listed under the same PNR reference, otherwise false).
20. If it is a group or has multiple passengers, extract "groupName" (e.g. tour or delegation title if noted), "groupSize" (number of passengers), and "travelersList" (list of full names of all passengers).

Format dates strictly as DD/MM/YYYY. If any field is missing or unreadable, return empty string or 0 for numeric fields.`;

      const response = await generateWithFallback(ai, {
        contents: {
          parts: [
            {
              inlineData: {
                data: cleanBase64,
                mimeType: finalMimeType,
              },
            },
            {
              text: prompt,
            },
          ],
        },
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              tickets: { type: Type.ARRAY, items: { type: Type.STRING }, description: "List of ticket numbers" },
              pnr: { type: Type.STRING, description: "PNR / Booking Reference code" },
              travelerName: { type: Type.STRING, description: "Passenger / Traveler Full Name" },
              travelersList: { type: Type.ARRAY, items: { type: Type.STRING }, description: "List of all traveler names if multi-passenger or group" },
              airline: { type: Type.STRING, description: "Airline name" },
              flightNo: { type: Type.STRING, description: "Flight number e.g. UL 225" },
              departureTime: { type: Type.STRING, description: "Flight Departure Time e.g. 10:30 AM" },
              arrivalTime: { type: Type.STRING, description: "Flight Arrival Time e.g. 02:45 PM" },
              returnFlightNo: { type: Type.STRING, description: "Return Flight number e.g. UL 226" },
              returnDepartureTime: { type: Type.STRING, description: "Return Departure Time e.g. 14:20" },
              returnArrivalTime: { type: Type.STRING, description: "Return Arrival Time e.g. 20:45" },
              departureLocation: { type: Type.STRING, description: "Departure Origin e.g. Colombo (CMB)" },
              arrivalLocation: { type: Type.STRING, description: "Arrival Destination e.g. Dubai (DXB)" },
              flyDate: { type: Type.STRING, description: "Fly Date in full DD/MM/YYYY format with 4-digit year" },
              returnDate: { type: Type.STRING, description: "Return Date in full DD/MM/YYYY format with 4-digit year or N/A" },
              tripType: { type: Type.STRING, description: "Trip Type: One Way, Round Trip, or Multi-City" },
              cabinClass: { type: Type.STRING, description: "Cabin Class e.g. Economy, Business" },
              baggageAllowance: { type: Type.STRING, description: "Baggage allowance e.g. 30 Kg" },
              totalAmount: { type: Type.NUMBER, description: "Total ticket price or fare" },
              costPrice: { type: Type.NUMBER, description: "Airline net / base cost if indicated" },
              sellingPrice: { type: Type.NUMBER, description: "Selling ticket price / gross fare" },
              supplier: { type: Type.STRING, description: "Supplier or issuing agency" },
              reissueCategory: { type: Type.STRING, description: "Reissue category or status" },
              isGroupBooking: { type: Type.BOOLEAN, description: "True if multiple passengers/tickets share the same PNR" },
              groupName: { type: Type.STRING, description: "Group or tour reference name if mentioned" },
              groupSize: { type: Type.NUMBER, description: "Total count of passengers in the booking" },
            },
            required: ["pnr", "travelerName", "airline"],
          },
        },
      });

      const parsedData = safeParseModelJson(response.text);

      // Ensure full dates with 4-digit year for air tickets
      if (parsedData.flyDate) parsedData.flyDate = normalizeToFullDateServer(parsedData.flyDate);
      if (parsedData.returnDate && parsedData.returnDate !== 'N/A') {
        parsedData.returnDate = normalizeToFullDateServer(parsedData.returnDate);
      }

      res.json({
        success: true,
        data: parsedData,
        imageAttachment: resolvedDataUrl || undefined,
      });
    } catch (error: any) {
      console.error("Air Ticket Parsing Error:", error);
      const classified = classifyGeminiError(error, "Failed to process air ticket document");
      res.status(classified.statusCode).json({
        success: false,
        isQuotaExceeded: classified.isQuotaExceeded,
        imageAttachment: resolvedDataUrl || undefined,
        error: classified.message,
      });
    }
  });

  // API Route to verify visa status against UAE ICP immigration rules
  app.post("/api/check-visa-status", async (req, res) => {
    try {
      const { passportNo, passportExpiry, visaCategory, entryDate, expiryDate, currentStatus, icpFileNo, unifiedNumber, dob, nationality } = req.body;

      const ai = getAI();
      const prompt = `You are an immigration & visa compliance assistant specializing in UAE ICP (Federal Authority for Identity, Citizenship, Customs and Port Security) and GDRFA visa validity standards.

Evaluate the following visa application details:
- Passport Number: ${passportNo || "N/A"}
- Passport Expiry: ${passportExpiry || "N/A"}
- Nationality: ${nationality || "N/A"}
- Date of Birth: ${dob || "N/A"}
- UAE Unified Number (UID/UDB): ${unifiedNumber || "N/A"}
- Visa Category: ${visaCategory || "N/A"}
- Entry Date: ${entryDate || "N/A"}
- Recorded Visa Expiry Date: ${expiryDate || "N/A"}
- Current Status: ${currentStatus || "N/A"}
- ICP Application/File No: ${icpFileNo || "N/A"}

Current Date: ${new Date().toISOString().split("T")[0]}

Tasks:
1. Verify if the passport has at least 6 months validity remaining from today.
2. Compute the exact Visa Expiry Date (formatted DD/MM/YYYY):
   - If Entry Date is provided (e.g. 09/06/2025) and Visa Category is e.g. 60 Days, calculate Entry Date + 60 days = exact Expiry Date (e.g. 08/08/2025).
   - If 30 Days, calculate Entry Date + 30 days.
   - If 30 Days Extension, add 30 days to the previous expiry date.
   - If Expiry Date was explicitly provided or on visa, confirm or correct it.
   - If no Entry Date is provided, leave calculatedEntryDate empty and compute validity window from approval date if known.
3. Determine if the visa is Active/Valid, Extended, Used, Expired/Overdue, or Needs Action.
4. Recommend the exact updated status among: ["Posted", "Approved", "Rejected", "Cancelled", "Used", "Extended", "Closed", "OutPass"].
   - If current date is past expiry date and traveler is still inside UAE, mark "Extended" or "Overdue/Action Needed".
   - If entry date is present and valid, mark "Approved" or "Extended" or "Used" depending on usage.
5. Detail the two ICP File Validity search methods:
   - Option 1 (By Visa / UID): File Type = Visa, Search By = UID Number (${unifiedNumber || 'N/A'}), DOB (${dob || 'N/A'}), Nationality (${nationality || 'SRI LANKAN'})
   - Option 2 (By Passport): File Type = Visa, Search By = Passport Information, Passport No (${passportNo || 'N/A'}), Expiry (${passportExpiry || 'N/A'}), Nationality (${nationality || 'SRI LANKAN'})
6. Provide concise verification analysis.`;

      const response = await generateWithFallback(ai, {
        contents: prompt,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              recommendedStatus: { type: Type.STRING, description: "Suggested status e.g. Approved, Extended, Used" },
              calculatedExpiryDate: { type: Type.STRING, description: "Exact computed or verified visa expiry date in DD/MM/YYYY" },
              calculatedEntryDate: { type: Type.STRING, description: "Verified entry date in DD/MM/YYYY" },
              isValid: { type: Type.BOOLEAN, description: "Whether visa/passport is valid" },
              daysRemaining: { type: Type.INTEGER, description: "Days remaining before expiry (negative if expired)" },
              passportValidMonths: { type: Type.NUMBER, description: "Months remaining on passport" },
              notes: { type: Type.STRING, description: "Summary analysis & compliance advice" },
              icpQueryLink: { type: Type.STRING, description: "Official ICP portal URL" },
            },
            required: ["recommendedStatus", "calculatedExpiryDate", "isValid", "daysRemaining", "notes"],
          },
        },
      });

      const parsed = safeParseModelJson(response.text);
      res.json({
        success: true,
        checkedAt: new Date().toLocaleDateString("en-GB") + " " + new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }),
        data: parsed,
        portalUrl: "https://smartservices.icp.gov.ae/echannels/web/client/default.html#/fileValidity",
      });
    } catch (error: any) {
      console.error("Status Check Error:", error);
      const classified = classifyGeminiError(error, "Failed to check visa status", false);
      res.status(classified.statusCode).json({
        success: false,
        isQuotaExceeded: classified.isQuotaExceeded,
        error: classified.message,
      });
    }
  });

  // Check if original brand logo exists on disk
  app.get("/api/current-logo", (req, res) => {
    const publicPath = path.join(process.cwd(), "public");
    const files = ["logos_page-0002.jpg", "logo.png", "logo.jpg"];
    for (const f of files) {
      if (fs.existsSync(path.join(publicPath, f))) {
        return res.json({ exists: true, url: `/${f}?t=${fs.statSync(path.join(publicPath, f)).mtimeMs}` });
      }
    }
    return res.json({ exists: false, url: null });
  });

  // Upload original logo binary file directly
  app.post("/api/upload-logo", async (req, res) => {
    try {
      const { imageBase64 } = req.body;
      if (!imageBase64) {
        return res.status(400).json({ success: false, error: "Missing imageBase64 data" });
      }

      const base64Data = imageBase64.replace(/^data:image\/\w+;base64,/, "");
      const buffer = Buffer.from(base64Data, "base64");

      const publicDir = path.join(process.cwd(), "public");
      await fsPromises.mkdir(publicDir, { recursive: true });
      await fsPromises.writeFile(path.join(publicDir, "logos_page-0002.jpg"), buffer);
      await fsPromises.writeFile(path.join(publicDir, "logo.png"), buffer);

      const distDir = path.join(process.cwd(), "dist");
      if (fs.existsSync(distDir)) {
        await fsPromises.writeFile(path.join(distDir, "logos_page-0002.jpg"), buffer);
        await fsPromises.writeFile(path.join(distDir, "logo.png"), buffer);
      }

      console.log("Original logo successfully saved to public/logos_page-0002.jpg and logo.png");
      return res.json({ success: true, url: `/logos_page-0002.jpg?t=${Date.now()}` });
    } catch (err: any) {
      console.error("Failed to save logo:", err);
      return res.status(500).json({ success: false, error: err.message || "Failed to save logo" });
    }
  });

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true });
  });

  // Vite middleware for development vs static for production
  if (process.env.NODE_ENV !== "production") {
    const vitePromise = createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    vitePromise.catch((err) => {
      console.error("Failed to initialize Vite dev middleware:", err);
    });
    app.use(async (req, res, next) => {
      try {
        const vite = await vitePromise;
        vite.middlewares(req, res, next);
      } catch (err) {
        next(err);
      }
    });
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Fatal server startup error:", err);
  process.exit(1);
});
