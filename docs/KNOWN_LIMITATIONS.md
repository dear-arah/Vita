# Known limitations

## Clinical

- Not a medical device. No clinical validation of any kind.
- Warning signs are matched by wording. Unusual phrasing, typos, mis-heard speech or other languages can be missed. Silence from the rules never means a patient is safe.
- A high pain score alone does not raise a flag. A clinician must decide such thresholds.
- Hotline numbers (911, NCMH 1553) must be re-checked before real use.

## Conversation

- The built-in assistant understands English and a few Filipino symptom words, from a limited symptom list. Anything else is kept as the patient's own words.
- It can misread complex sentences. The review step exists for this.
- The optional AI model has had only a short trial with `qwen3.5:2b` (a few fictional turns). It adds several seconds per reply, and unusable replies are swapped for a backup model's or a built-in one.
- **Backup models have had only a short trial.** Groq and Gemini each answered a few fictional turns (2026-12-21); xAI has not been tried. Fallback between models was tested with stand-ins.

## Voice

- Browser voice needs Chrome, Edge or Safari and internet. The browser vendor processes the audio. Firefox is not supported.
- Real microphone use has not been tested: the automated test browser blocks it. The conversation loop was tested with simulated speech.
- **Agora voice has had only short tests** with a computer-spoken recording (call start, live captions, pauses). Its replies through a public tunnel have not been checked end to end by an automated test.
- To allow for pauses, Agora waits for a sentence to sound finished (English only). It can still answer too early; if you keep talking, the two pieces are joined into one message.
- Live captions can briefly show words run together before correcting themselves.
- Agora calls give no confidence score, so unclear words are not read back; the patient must catch them at review.
- Agora calls are English only. Messages typed during a call are not read aloud.

## Avatar

- Tested with a 45-second session on the free plan, driven by typed messages in a desktop browser. Not tested with the user's own voice, on a real phone or in Safari.
- The free plan allows 3 minutes per session and 30 minutes a month, so the avatar covers only part of an intake. Its terms say no commercial use.
- Vita counts only the minutes it starts. The true balance is on Anam's dashboard.
- Anam is told not to keep recordings, but this was not checked on its side.

## Product

- No sign-in, user roles, organisation separation, audit log or encryption at rest.
- One demo organisation; settings are shared by everyone using this computer.
- Tested at phone screen size in a desktop browser, not on a real phone. A phone's microphone would need an https address.
- Printing to PDF uses the browser. Mobile SDKs and medical record (FHIR/HL7) connections are not built.

## Required before real patients

1. Authentication, authorisation and separation between organisations
2. HTTPS, encryption, audit logging, rate limiting, backups and data retention rules
3. Privacy and legal review, including the Philippine Data Privacy Act of 2012, and proper consent
4. Clinician-approved protocols and clinical safety testing
5. Data processing agreements with any speech or AI provider
6. Production database and hosting
