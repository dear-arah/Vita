// Deterministic screening. No AI model takes part in this decision.
import type { AgentConfig, SafetyEvent, SafetyLevel } from "../../shared/types.ts";
import { isNegated } from "../agent/text.ts";
import { CORE_RULES, type SafetyRule } from "./rules.ts";

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Core rules are always on. Organisations may add rules and switch off their own. */
export function activeRules(config: AgentConfig): SafetyRule[] {
  const custom: SafetyRule[] = config.customRules
    .filter((r) => r.enabled && r.phrases.length)
    .map((r) => ({ id: r.id, label: r.label, level: "emergency", patterns: r.phrases.map(escapeRegex) }));
  return [...CORE_RULES, ...custom];
}

export function screen(text: string, rules: SafetyRule[]): SafetyRule[] {
  const input = text.replace(/[’‘]/g, "'");
  return rules.filter((rule) =>
    rule.patterns.some((pattern) => {
      for (const match of input.matchAll(new RegExp(pattern, "gi"))) {
        // Crisis statements are never dismissed because of a nearby "not".
        if (rule.level === "crisis" || !isNegated(input, match.index)) return true;
      }
      return false;
    }),
  );
}

export function safetyEvent(rule: { id: string; label: string; level: SafetyLevel }, statement: string): SafetyEvent {
  return {
    id: crypto.randomUUID(),
    ruleId: rule.id,
    label: rule.label,
    level: rule.level,
    statement,
    at: new Date().toISOString(),
    simulated: true,
  };
}

export function urgentGuidance(level: SafetyLevel): string {
  if (level === "crisis") {
    return "I'm really glad you told me. You deserve support right now. Please call 911 if you are in immediate danger, or the NCMH Crisis Hotline at 1553 (Philippines), and reach out to someone you trust to stay with you. If you're outside the Philippines, call your local emergency number. I've stopped the intake so you can get help first.";
  }
  return "What you've described could be a medical emergency. Please stop here and get help now: call 911 (the Philippine national emergency hotline) or your local emergency number, or go to the nearest emergency room. Don't drive yourself if you feel unwell. I've stopped the routine questions.";
}

export const URGENT_REMINDER =
  "Please don't wait on this chat. Call 911 or your local emergency number, or go to the nearest emergency room now.";
