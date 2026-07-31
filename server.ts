import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI, Modality } from "@google/genai";
import dotenv from "dotenv";

dotenv.config();

const app = express();
const PORT = 3000;

app.use(express.json({ limit: "20mb" }));

// Initialize Gemini SDK with telemetry header
const ai = process.env.GEMINI_API_KEY
  ? new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  })
  : null;

// In-memory appointments store for demo
interface Appointment {
  id: string;
  name: string;
  phone: string;
  email: string;
  date: string;
  time: string;
  service: string;
  doctor?: string;
  message?: string;
  status: string;
  createdAt: string;
}

const appointments: Appointment[] = [
  {
    id: "APT-8042",
    name: "Sarah Jenkins",
    phone: "+1 (555) 234-5678",
    email: "sarah.j@example.com",
    date: "2026-08-05",
    time: "10:00 AM",
    service: "Teeth Whitening",
    doctor: "Dr. Alexander Wright",
    message: "First time visit for cosmetic consultation.",
    status: "Confirmed",
    createdAt: new Date().toISOString(),
  },
  {
    id: "APT-8043",
    name: "Michael Chang",
    phone: "+1 (555) 876-5432",
    email: "m.chang@example.com",
    date: "2026-08-06",
    time: "02:30 PM",
    service: "Dental Implants",
    doctor: "Dr. Elena Rostova",
    message: "Follow up on implant assessment.",
    status: "Confirmed",
    createdAt: new Date().toISOString(),
  },
];

// API Routes
app.get("/api/health", (_req, res) => {
  res.json({ status: "ok", clinic: "Dental Care Clinic" });
});

// Appointments API
app.get("/api/appointments", (_req, res) => {
  res.json({ success: true, appointments });
});

app.post("/api/appointments", (req, res) => {
  const { name, phone, email, date, time, service, doctor, message } = req.body;

  if (!name || !phone || !email || !date || !time || !service) {
    return res.status(400).json({
      success: false,
      error: "Please provide name, phone, email, date, time, and service.",
    });
  }

  const id = `APT-${Math.floor(1000 + Math.random() * 9000)}`;
  const newAppointment: Appointment = {
    id,
    name,
    phone,
    email,
    date,
    time,
    service,
    doctor: doctor || "Any Available Specialist",
    message: message || "",
    status: "Confirmed",
    createdAt: new Date().toISOString(),
  };

  appointments.unshift(newAppointment);

  return res.json({
    success: true,
    message: "Appointment booked successfully!",
    appointment: newAppointment,
  });
});

// Contact Form API
app.post("/api/contact", (req, res) => {
  const { name, email, phone, subject, message } = req.body;
  if (!name || !email || !message) {
    return res.status(400).json({
      success: false,
      error: "Name, email and message are required.",
    });
  }
  return res.json({
    success: true,
    message: "Thank you! Your message has been received. Our team will contact you shortly.",
    ticketId: `MSG-${Math.floor(100000 + Math.random() * 900000)}`,
  });
});

// Gemini AI Chat Advisor Endpoint
app.post("/api/ai/chat", async (req, res) => {
  try {
    if (!ai) {
      return res.status(503).json({
        success: false,
        error: "Gemini API Key is not configured. Please add GEMINI_API_KEY in Secrets.",
      });
    }

    const { message, history } = req.body;

    if (!message) {
      return res.status(400).json({ success: false, error: "Message is required." });
    }

    const systemInstruction = `You are "Dr. Smile", an empathetic, knowledgeable, and friendly AI Dental Health Assistant at Dental Care Clinic.
Provide helpful, professional, clear, and reassuring dental care advice. 
Always remind patients that while you can offer general dental guidance, emergency care or official diagnosis requires a physical dental exam.
Recommend Dental Care Clinic services when appropriate (e.g., Teeth Whitening, Implants, Root Canal, Braces, Emergency Dental Care).
Keep responses concise, formatted cleanly with bullet points or short paragraphs.`;

    const chat = ai.chats.create({
      model: "gemini-3.6-flash",
      config: {
        systemInstruction,
        temperature: 0.7,
      },
    });

    // Replay prior history if provided
    if (Array.isArray(history) && history.length > 0) {
      for (const item of history.slice(-6)) {
        if (item.role === "user") {
          await chat.sendMessage({ message: item.content });
        }
      }
    }

    const response = await chat.sendMessage({ message });
    const reply = response.text || "I am here to help with any dental health questions you may have.";

    return res.json({ success: true, reply });
  } catch (err: any) {
    console.error("AI Chat Error:", err);
    return res.status(500).json({
      success: false,
      error: err?.message || "Failed to get AI response.",
    });
  }
});

// Gemini Text to Speech (TTS) Endpoint
app.post("/api/ai/tts", async (req, res) => {
  try {
    if (!ai) {
      return res.status(503).json({
        success: false,
        error: "Gemini API Key is not configured.",
      });
    }

    const { text } = req.body;
    if (!text) {
      return res.status(400).json({ success: false, error: "Text is required for audio generation." });
    }

    const response = await ai.models.generateContent({
      model: "gemini-3.1-flash-tts-preview",
      contents: [{ parts: [{ text: `Say warmly and clearly: ${text.slice(0, 300)}` }] }],
      config: {
        responseModalities: [Modality.AUDIO],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName: "Kore" },
          },
        },
      },
    });

    const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;

    if (!base64Audio) {
      return res.status(500).json({ success: false, error: "No audio stream generated." });
    }

    return res.json({ success: true, audioBase64: base64Audio });
  } catch (err: any) {
    console.error("TTS Error:", err);
    return res.status(500).json({
      success: false,
      error: err?.message || "Failed to synthesize speech.",
    });
  }
});

// Gemini Image Analysis Endpoint (Analyze smile or dental image)
app.post("/api/ai/analyze-image", async (req, res) => {
  try {
    if (!ai) {
      return res.status(503).json({
        success: false,
        error: "Gemini API Key is not configured.",
      });
    }

    const { imageBase64, mimeType, prompt } = req.body;
    if (!imageBase64) {
      return res.status(400).json({ success: false, error: "Image data is required." });
    }

    const cleanBase64 = imageBase64.replace(/^data:image\/\w+;base64,/, "");

    const response = await ai.models.generateContent({
      model: "gemini-3.6-flash",
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: mimeType || "image/jpeg",
              data: cleanBase64,
            },
          },
          {
            text:
              prompt ||
              "Analyze this image from a dental perspective. Provide observations on oral hygiene, alignment, whitening potential, or visible care needs. Note that this is an AI pre-screening and encourage booking an appointment for an in-person dental evaluation.",
          },
        ],
      },
      config: {
        systemInstruction:
          "You are a professional dental AI consultant. Offer polite, encouraging, and clear observations on smile aesthetics, hygiene, or general tooth condition. Keep output structured with bullet points and friendly tips.",
      },
    });

    return res.json({ success: true, analysis: response.text });
  } catch (err: any) {
    console.error("Image Analysis Error:", err);
    return res.status(500).json({
      success: false,
      error: err?.message || "Failed to analyze image.",
    });
  }
});

// Start Server with Vite Middleware
async function start() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Dental Care Clinic Server running on http://0.0.0.0:${PORT}`);
  });
}

start();
