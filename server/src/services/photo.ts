import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { config } from "../config";
import { HttpError } from "../http";

/**
 * Food photo recognition. Only the image is sent to the provider - no name, profile or logs.
 * Switch providers with PHOTO_PROVIDER=gemini|anthropic in server/.env.
 */

export const PhotoResult = z.object({
  items: z.array(z.object({
    name: z.string().describe("Common name of the dish or food, e.g. 'dal tadka', 'jeera rice', 'chapati'"),
    searchTerms: z.array(z.string()).describe("Other names for it, including Hindi/regional names, e.g. ['roti', 'phulka']"),
    grams: z.number().describe("Estimated edible weight on the plate in grams"),
    confidence: z.enum(["high", "medium", "low"]),
    per100g: z.object({
      kcal: z.number(), protein: z.number(), carbs: z.number(), fat: z.number(), fiber: z.number(),
    }).describe("Estimated nutrition per 100 g as served (including oil/ghee used in cooking)"),
  })),
  notes: z.string().describe("One short sentence for the user, e.g. what was hard to see. Empty if nothing to add."),
});
export type PhotoResult = z.infer<typeof PhotoResult>;

const PROMPT = `You are a nutrition assistant for an Indian fitness app. Identify every distinct food and drink in this photo.
- Use common Indian names where they apply (e.g. "dal tadka", "aloo gobi", "chapati", "idli", "sambar", "paneer butter masala").
- List each item separately: a thali is several items. Count pieces where you can (e.g. 3 chapatis = one item, grams for all 3).
- Estimate grams from the plate, bowl, katori and utensils for scale. A katori holds ~150 g; a chapati is ~40 g; a cup of cooked rice is ~150 g.
- Nutrition per 100 g should reflect typical home cooking, including oil or ghee.
- If the photo has no food, return an empty items list and say so in notes.`;

export const providerLabel = () => (config.photoProvider === "gemini" ? "Google Gemini" : "Anthropic Claude");
export const photoEnabled = () =>
  (config.photoProvider === "gemini" && !!config.geminiKey) || (config.photoProvider === "anthropic" && !!config.anthropicKey);
/** True when the provider's terms let it use the photos to improve its own products. */
export const sharesForTraining = () => config.photoProvider === "gemini" && config.geminiFreeTier;

const TEXT_PROMPT = `You are a nutrition assistant for an Indian fitness app. The user describes what they ate, in English, Hindi, Hinglish or another Indian language, typed or dictated.
List every distinct food and drink they mention.
- Use common Indian names (e.g. "chapati", "dal tadka", "jeera rice", "masala chai"). Put the user's own words and Hindi/regional names in searchTerms.
- Convert household amounts to grams: 1 roti/chapati ~40 g, 1 paratha ~80 g, 1 katori dal/sabzi/curd ~150 g, 1 bowl ~250 g, 1 plate rice ~200 g,
  1 cup chai ~150 ml, 1 glass ~250 ml, 1 idli ~40 g, 1 dosa ~100 g, 1 egg ~50 g, 1 scoop whey ~30 g. "Thoda"/"a little" means about half a normal portion.
- If no amount is given, assume one normal home portion and set confidence to "medium".
- For restaurant or packaged items, estimate from the typical recipe.
- Nutrition per 100 g should reflect typical home cooking, including oil or ghee.
- If the text names no food, return an empty items list and say so in notes.

What they ate:
`;

export async function analyzePhoto(base64: string, mimeType: "image/jpeg" | "image/png" | "image/webp"): Promise<PhotoResult> {
  if (!photoEnabled()) throw new HttpError(503, "Photo logging isn't set up on the server yet.");
  return config.photoProvider === "gemini"
    ? gemini([{ inline_data: { mime_type: mimeType, data: base64 } }, { text: PROMPT }])
    : claude([{ type: "image", source: { type: "base64", media_type: mimeType, data: base64 } }, { type: "text", text: PROMPT }]);
}

/** Turns a typed or dictated meal ("2 roti, 1 katori dal, thoda chawal") into foods with grams. */
export async function analyzeText(text: string): Promise<PhotoResult> {
  if (!photoEnabled()) throw new HttpError(503, "AI food logging isn't set up on the server yet.");
  return config.photoProvider === "gemini"
    ? gemini([{ text: TEXT_PROMPT + text }])
    : claude([{ type: "text", text: TEXT_PROMPT + text }]);
}

// ---------- Claude ----------
type ClaudeContent = Anthropic.Beta.BetaContentBlockParam[];

async function claude(content: ClaudeContent): Promise<PhotoResult> {
  const client = new Anthropic({ apiKey: config.anthropicKey });
  const response = await client.beta.messages.parse({
    model: config.photoClaudeModel,
    max_tokens: 16000,
    output_config: { effort: "low", format: betaZodOutputFormat(PhotoResult) },
    // If the model declines a request, the API retries it on a fallback model automatically.
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    messages: [{ role: "user", content }],
  });
  if (response.stop_reason === "refusal" || !response.parsed_output) {
    throw new HttpError(422, "Couldn't work out the food. Try again, or search for it instead.");
  }
  return response.parsed_output;
}

// ---------- Gemini (REST) ----------
const NUM = { type: "NUMBER" };
const GEMINI_SCHEMA = {
  type: "OBJECT",
  properties: {
    items: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          name: { type: "STRING" },
          searchTerms: { type: "ARRAY", items: { type: "STRING" } },
          grams: NUM,
          confidence: { type: "STRING", enum: ["high", "medium", "low"] },
          per100g: {
            type: "OBJECT",
            properties: { kcal: NUM, protein: NUM, carbs: NUM, fat: NUM, fiber: NUM },
            required: ["kcal", "protein", "carbs", "fat", "fiber"],
          },
        },
        required: ["name", "searchTerms", "grams", "confidence", "per100g"],
      },
    },
    notes: { type: "STRING" },
  },
  required: ["items", "notes"],
};

type GeminiPart = { text: string } | { inline_data: { mime_type: string; data: string } };

async function gemini(parts: GeminiPart[]): Promise<PhotoResult> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(config.geminiModel)}:generateContent`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": config.geminiKey },
    body: JSON.stringify({
      contents: [{ role: "user", parts }],
      generationConfig: { responseMimeType: "application/json", responseSchema: GEMINI_SCHEMA, temperature: 0.2 },
    }),
    signal: AbortSignal.timeout(60_000),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    console.error(`[photo] Gemini ${res.status}: ${body.slice(0, 500)}`);
    if (res.status === 404) console.error(`[photo] Model "${config.geminiModel}" not found. Set GEMINI_MODEL in server/.env to a current model from https://ai.google.dev/gemini-api/docs/models`);
    if (res.status === 429) throw new HttpError(429, "The food AI is busy right now. Please try again in a minute.");
    throw new HttpError(502, "Food recognition failed. Please try again.");
  }
  const json = (await res.json()) as { candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] } }[] };
  const text = json.candidates?.[0]?.content?.parts?.filter((p) => !p.thought).map((p) => p.text ?? "").join("") ?? "";
  try {
    return PhotoResult.parse(JSON.parse(text));
  } catch {
    console.error("[photo] Gemini returned unexpected output:", text.slice(0, 500));
    throw new HttpError(422, "Couldn't work out the food. Try again, or search for it instead.");
  }
}
