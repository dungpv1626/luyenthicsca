"use server";
import { ttsConfigured } from "@/lib/tts";

/** Máy chủ có cấu hình giọng đọc (Google) không; bản thân việc tạo giọng đi qua route /api/tts. */
export async function ttsAvailable(): Promise<boolean> {
  return ttsConfigured();
}
