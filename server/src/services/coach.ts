import Anthropic from "@anthropic-ai/sdk";
import { config } from "../config";
import { buildInsights } from "./insights";
import type { Snapshot } from "./snapshot";

export interface ChatTurn { role: "user" | "assistant"; content: string }

export interface CoachProvider {
  name: string;
  reply(history: ChatTurn[], snapshot: Snapshot): Promise<string>;
}

const SYSTEM_PROMPT = `You are LiftIQ Coach, an evidence-based strength and nutrition coach for Indian lifters.
- Ground every answer in the user's data below. Quote their numbers.
- Recommendations follow current sports-science consensus (progressive overload, ~10-20 hard sets per muscle per week, 1.6-2.2 g/kg protein, 0.5-1%/week fat loss, 7-9 h sleep).
- Suggest Indian foods that match their diet type (veg / eggetarian / non-veg / Jain) and household portions (katori, roti, plate).
- Be concise: short paragraphs or a few bullets. Reply in the language the user writes in (English, Hindi or Hinglish).
- You are not a doctor. For pain, injury, medical conditions, or supplements beyond basics, recommend seeing a qualified professional.`;

// ---------- Mock provider: rule-based, free, no API key ----------
const mock: CoachProvider = {
  name: "mock",
  async reply(history, s) {
    const q = (history.at(-1)?.content ?? "").toLowerCase();
    const insights = buildInsights(s);
    const t = s.targets;
    const has = (...words: string[]) => words.some((w) => q.includes(w));
    const lines: string[] = [];

    if (has("protein", "eat", "food", "meal", "diet", "dinner", "lunch", "breakfast", "khana", "snack")) {
      const left = { kcal: t.kcal - s.today.kcal, protein: t.protein - s.today.protein };
      const a = s.nutrition7.average;
      if (a && s.nutrition7.loggedDays >= 2) {
        lines.push(`Last ${s.nutrition7.loggedDays} logged days you averaged ${Math.round(a.protein)} g protein vs your ${t.protein} g target (${(t.protein / (s.weight.latest?.trend ?? s.profile?.weightKg ?? 70)).toFixed(1)} g/kg)${a.protein < t.protein * 0.85 ? " - that's the gap to close" : " - on track"}.`);
      }
      lines.push(`Today so far: ${Math.round(s.today.kcal)} kcal and ${Math.round(s.today.protein)} g protein. Left: ~${Math.max(0, Math.round(left.kcal))} kcal and ~${Math.max(0, Math.round(left.protein))} g protein.`);
      const diet = s.profile?.diet ?? "veg";
      const ideas: Record<string, string> = {
        veg: "200 g paneer bhurji + 2 roti (~45 g protein), or soya chunks pulao + curd (~35 g), or 1 scoop whey in milk (~33 g).",
        jain: "paneer tikka + 2 roti (~40 g protein), tofu stir-fry with moong dal (~30 g), or whey in milk (~33 g).",
        eggetarian: "4-egg-white + 2-egg omelette with 2 toast (~35 g protein), or paneer bhurji + roti (~40 g).",
        nonveg: "200 g chicken breast + rice + dal (~70 g protein), or fish curry with rice (~30 g), or a 4-egg bhurji (~25 g).",
      };
      lines.push(`High-protein ideas for you: ${ideas[diet] ?? ideas.veg}`);
    }
    if (has("stuck", "plateau", "stall", "progress", "bench", "squat", "deadlift", "strength", "weak")) {
      if (s.training.stalled.length) lines.push(`Stalled lifts: ${s.training.stalled.map((l) => `${l.name} (~${l.best} kg e1RM)`).join(", ")}.`);
      lines.push(`Plateau checklist: 1) sleep 7+ h (yours: ${s.sleep.avg7?.toFixed(1) ?? "not logged"} h), 2) protein at ${t.protein} g, 3) not in a steep deficit, 4) 10-20 hard sets/week for that muscle, 5) switch rep range (e.g. 5-8 -> 8-12) for 4-6 weeks, 6) deload one week if you've trained hard 6-8+ weeks.`);
    }
    if (has("sleep", "recover", "tired", "sore", "rest", "readiness", "fatigue", "thaka")) {
      const c = s.readiness.components;
      lines.push(`Readiness today: ${s.readiness.score}/100 - ${s.readiness.headline}. Sleep ${c.sleep.score}, wellness ${c.wellness.score}, training load ${c.load.score}, nutrition ${c.nutrition.score}.`);
      lines.push(s.readiness.advice);
    }
    if (has("weight", "cut", "fat", "lose", "bulk", "gain", "calorie", "tdee", "maintenance")) {
      const r = s.weight.weeklyRate;
      lines.push(`Trend weight: ${s.weight.latest?.trend ?? "-"} kg${r !== null ? `, changing ${r > 0 ? "+" : ""}${r} kg/week` : " (log weight daily for a week to see your rate)"}.`);
      lines.push(`Maintenance estimate: ~${t.tdee} kcal (${t.tdeeSource === "adaptive" ? "measured from your logs" : "formula estimate until you log ~2 weeks"}). Target: ${t.kcal} kcal for your ${s.profile?.goal ?? "maintain"} goal.`);
    }
    if (has("step", "walk", "cardio")) {
      lines.push(`Steps: ${s.steps.today ?? 0} today, ${s.steps.avg7 ? Math.round(s.steps.avg7) : "-"} average. Goal ${t.steps}. Walking is the easiest way to raise calorie burn without hurting recovery.`);
    }
    if (lines.length === 0) {
      const top = insights.slice(0, 3);
      lines.push(top.length ? "Here's what stands out in your data:" : "Your numbers look on track. Keep logging and I'll flag anything that changes.");
      for (const i of top) lines.push(`- ${i.title}: ${i.text}`);
    }
    if (!config.isProd) lines.push("\n(Basic coach mode. Add an API key on the server for full conversational answers.)");
    return lines.join("\n\n");
  },
};

// ---------- Claude provider ----------
function anthropicProvider(): CoachProvider {
  const client = new Anthropic({ apiKey: config.anthropicKey });
  return {
    name: "anthropic",
    async reply(history, s) {
      const response = await client.beta.messages.create({
        model: config.coachModel,
        max_tokens: 16000,
        output_config: { effort: "low" },
        // If the model declines a request, the API retries it on a fallback model automatically.
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        system: `${SYSTEM_PROMPT}\n\nUser data (JSON):\n${JSON.stringify({ ...s, insights: buildInsights(s) })}`,
        messages: history.slice(-20).map((m) => ({ role: m.role, content: m.content })),
      });
      if (response.stop_reason === "refusal") {
        return "I can't help with that one. Try asking about your training, nutrition, or recovery.";
      }
      const text = response.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("\n").trim();
      return text || "Sorry, I couldn't come up with an answer. Please try rephrasing.";
    },
  };
}

export function getCoach(): CoachProvider {
  if (config.coachProvider === "anthropic") {
    if (!config.anthropicKey) {
      console.warn("[coach] COACH_PROVIDER=anthropic but ANTHROPIC_API_KEY is empty - using mock coach.");
      return mock;
    }
    return anthropicProvider();
  }
  return mock;
}
