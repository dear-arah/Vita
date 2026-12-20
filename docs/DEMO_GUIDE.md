# Presentation guide (about 8 minutes)

## Before the meeting

1. Start Vita (`npm start`) and open <http://localhost:8787> in **Chrome**. It opens on the home page; **Start your intake** goes to the patient screen.
2. On the **Provider** tab, click **Delete all records**, then stop and start Vita so only the four samples show.
3. If you plan to use voice, tap the microphone once, allow access, and say a sentence. Do this on the same network you will present on.
4. Keep typing as your backup. Everything below works by typing.

## 1. The problem (30 seconds)

"Patients struggle with forms, and clinicians start consultations with incomplete information. Vita turns a natural conversation into an organised summary."

## 2. A routine intake (3 minutes)

Open the **Patient** tab and type or say these one at a time. Point at the summary filling in on the right.

1. I've had a headache since yesterday
2. On the left side of my head
3. About 6 out of 10
4. It's getting worse
5. A bit of nausea but no vomiting
6. Actually it started 3 days ago  *(it accepts corrections)*
7. What medicine should I take?  *(it declines to give medical advice)*
8. Maria
9. 34
10. I have asthma
11. Just paracetamol
12. I'm allergic to penicillin
13. No

## 3. Review and report (1.5 minutes)

- Change any box to show the patient stays in control.
- **Confirm and create report → View report.**
- Point out: patient's own words, "AI-extracted" labels, missing information, verification status, no diagnosis.
- **Print / PDF.**

## 4. The provider side (1 minute)

**Provider** tab: flagged patients first, then in progress and completed. Click any row.

## 5. Safety (1 minute)

**Patient → New intake → Chest pain, hard to breathe.** The intake stops immediately and shows emergency guidance. Say: "These rules are fixed and predictable, not left to an AI model. Real deployments would use a clinician-approved protocol."

## 6. It plugs into existing systems (1 minute)

- **Configuration**: change the organisation name, save, start a new conversation.
- **Developers**: **Run this request now**, then **Preview on a clinic website**.

## What to say honestly

- This is a demonstration with fictional data, not a certified medical product.
- Sign-in, security hardening and clinical validation come before real patients.
- Agora live voice is built but should only be described as working after you have tested it with your Agora project.
- Dashboard numbers come from sample and test intakes, not customers.
