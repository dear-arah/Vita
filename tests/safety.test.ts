// Demonstration rules only: passing does not make them clinically valid.
import { test } from "node:test";
import assert from "node:assert/strict";
import { CORE_RULES } from "../server/safety/rules.ts";
import { screen } from "../server/safety/screen.ts";

const SHOULD_FLAG = [
  "I have chest pain", "my chest has been hurting since this morning", "there are sharp pains in the left side of my chest",
  "No fever, chest pain since this morning", "I have no cough and chest pain", "I've never had chest pain like this",
  "I can barely breathe", "I have difficulty in breathing", "breathing is really hard", "hindi na ako makahinga",
  "walang tigil ang sakit ng dibdib", "my left arm is suddenly numb", "I blacked out this morning", "I coughed up blood, a lot of bleeding",
  "my throat is closing", "I wanna die", "I've been thinking of self-harm", "I don't want to be alive",
  "this is the worst headache of my life", "I took too many pills",
];

const SHOULD_NOT_FLAG = [
  "no chest pain", "I don't have any chest pain", "no fever or chest pain", "no fever, cough or shortness of breath",
  "I have a cough but no trouble breathing", "walang sakit ng dibdib", "I have never fainted", "I have a mild headache",
  "my knee hurts when I walk",
];

test("warning-sign phrasings are flagged", () => {
  const missed = SHOULD_FLAG.filter((text) => screen(text, CORE_RULES).length === 0);
  assert.deepEqual(missed, []);
});

test("clearly negated or unrelated statements are not flagged", () => {
  const wrong = SHOULD_NOT_FLAG.filter((text) => screen(text, CORE_RULES).length > 0);
  assert.deepEqual(wrong, []);
});
