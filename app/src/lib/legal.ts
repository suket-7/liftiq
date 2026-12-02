import { Linking } from "react-native";

/**
 * Public pages the stores require. Set these in eas.json (or .env) once the pages exist:
 * EXPO_PUBLIC_PRIVACY_URL, EXPO_PUBLIC_TERMS_URL, EXPO_PUBLIC_SUPPORT_EMAIL.
 */
export const PRIVACY_URL = process.env.EXPO_PUBLIC_PRIVACY_URL ?? "";
export const TERMS_URL = process.env.EXPO_PUBLIC_TERMS_URL ?? "";
export const SUPPORT_EMAIL = process.env.EXPO_PUBLIC_SUPPORT_EMAIL ?? "";

export const openUrl = (url: string) => { if (url) void Linking.openURL(url); };

export const HEALTH_NOTICE =
  "LiftIQ gives general fitness and nutrition guidance. It is not medical advice and does not diagnose or treat any condition. " +
  "Calorie targets, food values and AI coach answers are estimates. Talk to a doctor before starting a new diet or training plan, " +
  "especially if you are pregnant, under 18, have a medical condition, or have a history of eating disorders. Stop training and seek help if you feel pain, dizziness or chest discomfort.";
