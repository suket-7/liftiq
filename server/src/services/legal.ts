import { config } from "../config";
import { coachSharesForTraining, getCoach } from "./coach";
import { photoEnabled, providerLabel, sharesForTraining } from "./photo";

/**
 * The public privacy policy (/privacy) and terms (/terms) pages that the App Store and Play Store require.
 * Written from what the server actually does; update them when data handling changes.
 * Have them reviewed by a lawyer before launch.
 */

const UPDATED = "12 December 2026";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

function page(title: string, body: string) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} · LiftIQ</title>
<style>
  :root { color-scheme: light dark; }
  body { font: 16px/1.6 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; max-width: 720px; margin: 0 auto; padding: 32px 20px 64px; color: #1b1f24; background: #fff; }
  @media (prefers-color-scheme: dark) { body { color: #e6e9ee; background: #0b0f14; } a { color: #7cb7ff; } }
  h1 { font-size: 28px; margin: 0 0 4px; }
  h2 { font-size: 19px; margin: 32px 0 8px; }
  .muted { opacity: .7; font-size: 14px; }
  li { margin: 4px 0; }
</style>
</head>
<body>
${body}
</body>
</html>`;
}

const contact = () => {
  const email = esc(config.supportEmail || "the support address shown in the app");
  return config.supportEmail ? `<a href="mailto:${email}">${email}</a>` : email;
};
const operator = () => esc(config.operatorName || "the operator of LiftIQ");

function emailProvider() {
  if (config.resendKey) return "Resend, which sends our emails";
  if (config.smtpUser) return config.smtpHost.includes("gmail") ? "Google (Gmail), which sends our emails" : "our email provider";
  return "our email provider";
}

export function privacyPage() {
  const photoSection = photoEnabled()
    ? `<p>If you log a meal from a photo, or by typing or speaking what you ate, the photo or text is sent to <strong>${esc(providerLabel())}</strong> to identify the food. Only the photo or text is sent: not your name, email, profile or logs. We do not store the photo or text; we keep only the food entries you choose to save.${
      sharesForTraining()
        ? ` <strong>Google may use these photos and descriptions to improve its products</strong>, and human reviewers at Google may see them. The app tells you this before you first use it.`
        : ""
    } We ask for your permission before the first photo, and you can withdraw it at any time in Progress → Account.</p>`
    : `<p>Photo food logging is currently turned off. If we turn it on, the app will ask for your permission before any photo is sent, and this policy will be updated first.</p>`;

  const coach = getCoach();
  const coachSection = coach.sharedWith
    ? `<p>If you use the AI coach, your messages, your name, and a summary of your profile and recent logs (targets, food, training, weight, steps, sleep and check-ins) are sent to <strong>${esc(coach.sharedWith)}</strong>, to write the coach's replies. Your email address and password are not sent.${
        coachSharesForTraining()
          ? ` <strong>Google may use these chats and data to improve its products</strong>, and human reviewers at Google may read them. The app tells you this before you start.`
          : ""
      } The app asks for your permission before the coach reads your data, and you can withdraw it at any time in Progress → Account. If the AI service is busy, the coach answers from your data on our own server instead.</p>`
    : `<p>The AI coach currently writes its answers on our own server from your data; nothing is sent to an outside AI company. If we switch to an outside AI provider, the app will ask for your permission first and this policy will be updated.</p>`;

  return page("Privacy policy", `
<h1>Privacy policy</h1>
<p class="muted">Last updated ${UPDATED}</p>

<p>LiftIQ is a fitness app for logging workouts, food, sleep, steps and body weight. It is run by ${operator()} ("we", "us"). This policy explains what we collect, why, who we share it with, and the choices you have. It is written to meet India's Digital Personal Data Protection Act, 2023.</p>

<h2>What we collect</h2>
<ul>
  <li><strong>Account:</strong> your name, email address and password. We store only a scrambled (hashed) form of your password, never the password itself.</li>
  <li><strong>Profile:</strong> sex, birth year, height, weight, goal, activity level, training experience, diet type, training days and program, and step and sleep goals.</li>
  <li><strong>What you log:</strong> food entries and foods you add, workouts (exercises, sets, weights, reps, notes), workouts you save and exercises you mark as favourites, recipes and saved meals, water, body weight and measurements, exercise notes, cardio and sports sessions, daily steps, sleep, and morning check-ins (energy, soreness, stress, motivation).</li>
  <li><strong>Steps:</strong> on iPhone, with your permission, the app reads your step count from the phone's motion sensor. Elsewhere you type it in.</li>
  <li><strong>Health Connect and Apple Health:</strong> only if you connect them, LiftIQ reads your daily steps, sleep and resting heart rate, to fill in your logs and improve your readiness score. It never writes to them, never reads other health data, and never shares or sells what it reads, or uses it for advertising. Disconnect any time in your phone's settings.</li>
  <li><strong>AI coach chats:</strong> the messages you send to the coach and its replies.</li>
  <li><strong>Phone use at night (Android, only if you turn it on):</strong> for each night, the minutes your screen was on, how many times you picked up your phone, and your longest phone-free stretch.</li>
  <li><strong>Camera and photos:</strong> used only when you scan a barcode or photograph a meal. Barcode scanning happens on your phone. Meal photos are covered below. Progress photos you take of yourself are stored only on your phone and are never uploaded to us.</li>
</ul>
<p>We do not collect your location, contacts or advertising identifiers, we do not show ads, and we do not sell your data.</p>

<h2>Why we use it</h2>
<p>To run the app for you: to calculate your calorie, protein and nutrient targets, suggest workouts and weights, score your daily readiness, show your progress, answer your questions in the coach, and send you verification and password-reset codes. We process your data on the basis of your consent, which you give when you create an account and when you turn on the AI coach or photo logging.</p>

<h2>Health information</h2>
<p>Some of this data is about your health and body. We use it only to provide the features above. LiftIQ gives general fitness guidance, not medical advice.</p>

<h2>Who we share it with</h2>
<p>We share data only with the services that run LiftIQ, and only what each one needs:</p>
<ul>
  <li><strong>Cloud hosting and database providers</strong>, which store your data and run our server on our behalf.</li>
  <li><strong>${esc(emailProvider())}</strong>: your name and email address, to deliver verification and password-reset codes.</li>
  <li><strong>Open Food Facts</strong>, a public food database: when you scan a barcode we don't know yet, we look up the barcode number there. Nothing about you is sent.</li>
</ul>
<h3>Friends and trainers</h3>
<p>You can connect with other LiftIQ users by sharing your invite code. <strong>Friends</strong> see your first name and this week's totals: workouts, hard sets and your logging streak. Nothing else. If you join a <strong>trainer</strong> (a user who turned on trainer mode), you agree to let them see your name, goal, diet type, targets, food totals, workouts, weight trend, sleep, steps and readiness, and to send you notes in the app. You can remove a friend or leave your trainer at any time in Progress → Friends &amp; trainer, which ends their access straight away.</p>

<h3>Phone use at night (Android)</h3>
<p>If you turn on "Phone at night", the app uses Android's usage access to read when your screen was on and which apps you used between your bedtime and wake time. This is worked out on your phone. The names of the apps stay on your phone; only three totals are sent to our server: screen minutes, pickups and the longest phone-free stretch, which we use to estimate how much sleep you lost. Nothing is sent to an AI company except as part of your coach summary, if you also use the AI coach. You can turn it off in the app (Recovery → Phone at night), which deletes the saved totals, and revoke usage access in your phone's settings.</p>

<h3>AI coach</h3>
${coachSection}
<h3>Meal photos</h3>
${photoSection}
<h3>Foods you add with a barcode</h3>
<p>If you add a packaged food from its label and include its barcode, that food (name, brand and nutrition values) becomes available to other LiftIQ users who scan the same barcode. It is never linked to your name or account. Foods you add without a barcode are visible only to you.</p>
<p>We may also disclose data if the law requires it.</p>

<h2>How long we keep it</h2>
<ul>
  <li>Your account and logs are kept until you delete them or your account.</li>
  <li>Sign-ups whose email is never confirmed are deleted after 7 days.</li>
  <li>Counters that enforce daily limits on the coach and photo logging contain no message text or images and are deleted after 2 days.</li>
  <li>Database backups kept by our provider are overwritten on their normal cycle.</li>
</ul>

<h2>Your rights and choices</h2>
<ul>
  <li><strong>Access and correct:</strong> see and edit your profile and logs in the app, or ask us for a copy of your data.</li>
  <li><strong>Delete:</strong> delete your account in the app (Progress → Delete account). This permanently erases your profile, logs, saved workouts, recipes, saved meals, coach chats and the foods you added without a barcode, straight away.</li>
  <li><strong>Withdraw consent:</strong> turn off the AI coach or photo logging in Progress → Account, or delete your account.</li>
  <li><strong>Complain:</strong> contact us below. If you're not satisfied with our answer, you may complain to the Data Protection Board of India.</li>
  <li><strong>Nominate:</strong> you may name someone to exercise these rights for you if you die or become unable to, by emailing us.</li>
</ul>

<h2>Security</h2>
<p>Data travels to our server over encrypted connections (HTTPS). Your login is stored in your phone's secure storage. Passwords are hashed. No system is perfectly secure; if a breach affects your data, we will tell you and the authorities as the law requires.</p>

<h2>Age</h2>
<p>LiftIQ is for adults aged 18 and over. We do not knowingly collect data from anyone younger. If you believe a child has an account, contact us and we will delete it.</p>

<h2>Contact and grievances</h2>
<p>For questions, requests or complaints about your data, email ${contact()}. We aim to reply within 7 days and to resolve grievances within 30 days.</p>

<h2>Changes</h2>
<p>If we change this policy, we will update the date above. If a change affects how your data is shared, we will tell you in the app first.</p>
`);
}

export function termsPage() {
  return page("Terms of use", `
<h1>Terms of use</h1>
<p class="muted">Last updated ${UPDATED}</p>

<p>These terms are an agreement between you and ${operator()} ("we", "us") for your use of the LiftIQ app. By creating an account you accept them. If you don't agree, please don't use LiftIQ.</p>

<h2>Who can use LiftIQ</h2>
<p>You must be at least 18 years old. You are responsible for keeping your password safe and for what happens under your account.</p>

<h2>Not medical advice</h2>
<p>LiftIQ gives general fitness and nutrition information. It is not medical advice and does not diagnose or treat any condition. Calorie targets, food values, workout suggestions, readiness scores and AI coach answers are estimates and may be wrong. Talk to a doctor before starting a new diet or training plan, especially if you are pregnant, have a medical condition, or have a history of eating disorders. Stop exercising and get help if you feel pain, dizziness or chest discomfort. You train at your own risk.</p>

<h2>AI features</h2>
<p>The AI coach and photo food logging use automated systems that can make mistakes, including wrong foods, portions or nutrition values. Check results before relying on them.</p>

<h2>Acceptable use</h2>
<p>Don't misuse LiftIQ: don't break the law with it, try to access other people's accounts or data, interfere with or overload the service, reverse-engineer it, or add false or harmful food information. We may suspend or close accounts that do.</p>

<h2>Your content</h2>
<p>What you log stays yours. You allow us to store and process it to run LiftIQ for you, as described in our <a href="/privacy">privacy policy</a>. If you add a packaged food with a barcode, you allow us to show that food's name, brand and nutrition values to other users, without your name.</p>

<h2>The service</h2>
<p>LiftIQ is provided "as is". We work to keep it running and accurate, but we don't promise it will always be available, error-free or suit your goals. We may change or stop features. You can stop using LiftIQ and delete your account at any time in the app.</p>

<h2>Liability</h2>
<p>To the extent the law allows, we are not liable for indirect or consequential losses, or for injury or health effects resulting from following the app's suggestions. Nothing in these terms limits rights you have under Indian consumer protection law that cannot be limited.</p>

<h2>Changes</h2>
<p>We may update these terms. If a change is significant, we will tell you in the app before it takes effect. Continuing to use LiftIQ after that means you accept the new terms.</p>

<h2>Law</h2>
<p>These terms are governed by the laws of India, and disputes are subject to the jurisdiction of the courts of India.</p>

<h2>Contact</h2>
<p>Email ${contact()}.</p>
`);
}
