import express from "express";
import path from "path";
import dotenv from "dotenv";
import { GoogleGenAI } from "@google/genai";
import { createServer as createViteServer } from "vite";

// Load environment variables
dotenv.config();

const app = express();
const PORT = 3000;

// Middleware
app.use(express.json());

// Initialize Gemini SDK lazily to prevent crashing on boot if key is missing
let aiClient: GoogleGenAI | null = null;
function getGeminiClient(): GoogleGenAI {
  if (!aiClient) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      throw new Error("GEMINI_API_KEY environment variable is required");
    }
    aiClient = new GoogleGenAI({ apiKey });
  }
  return aiClient;
}

// -------------------------------------------------------------------
// API Routes
// -------------------------------------------------------------------

// 1. Prioritize Tasks
app.post("/api/prioritize", async (req, res) => {
  try {
    const { tasks } = req.body;
    if (!tasks || !Array.isArray(tasks)) {
      return res.status(400).json({ error: "Invalid tasks provided" });
    }

    if (tasks.length === 0) {
      return res.json({
        prioritizedTaskIds: [],
        justification: "You have no tasks in your queue! Add some tasks to see intelligence prioritizations.",
        suggestions: ["Create a task for your main goals.", "Establish some habits to build consistent routines."]
      });
    }

    const ai = getGeminiClient();
    const prompt = `
You are Taskora AI, an intelligent, highly proactive productivity companion.
Analyze the following list of tasks for a user (could be a student, professional, or entrepreneur).
Order them by true priority and urgency (taking into account deadlines, high/medium/low priority selections, and description details).

Tasks List:
${JSON.stringify(tasks, null, 2)}

Return a JSON object containing:
1. "prioritizedTaskIds": An array of task ID strings in the recommended execution order.
2. "justification": A clean, scannable Markdown text explaining why they are in this order, highlighting potential conflicts or urgent deadlines that are at risk.
3. "suggestions": An array of 3 specific, context-aware suggestions for today's plan.

Ensure you return ONLY a clean JSON object. Do not include markdown code fence formatting (like \`\`\`json) in the response if possible, or if you do, make sure it is easily parsable. Just return the JSON structure directly.
`;

    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: prompt,
      config: {
        responseMimeType: "application/json"
      }
    });

    const responseText = response.text || "";
    const parsedData = JSON.parse(responseText.trim());
    res.json(parsedData);
  } catch (error: any) {
    console.error("Error in prioritize:", error);
    res.status(500).json({ error: error.message || "Failed to prioritize tasks" });
  }
});

// 2. Parse Email content for tasks
app.post("/api/parse-email", async (req, res) => {
  try {
    const { emailText } = req.body;
    if (!emailText) {
      return res.status(400).json({ error: "No email content provided" });
    }

    const ai = getGeminiClient();
    const prompt = `
You are Taskora AI, a proactive executive assistant.
Scan and parse the following email text. Identify any deadlines, assignments, meetings, bill payments, interviews, or important commitments.
Extract them as structured tasks with appropriate metadata.

Email Text:
"""
${emailText}
"""

Return a JSON object containing:
1. "tasks": An array of extracted tasks, where each task has:
   - "title": concise name of the task
   - "description": summarized context from the email (including links, sender, or details if any)
   - "priority": "high", "medium", or "low"
   - "dueDate": Date string in "YYYY-MM-DD" format (estimate relative to today: ${new Date().toISOString().split('T')[0]} if relative words like 'tomorrow', 'next Monday', or 'by Friday' are used)
   - "category": "School", "Work", "Personal", "Finance", or "Urgent"
2. "summary": A concise 1-2 sentence overview of what this email is about.

Return ONLY a clean JSON object matching the schema.
`;

    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: prompt,
      config: {
        responseMimeType: "application/json"
      }
    });

    const parsedData = JSON.parse((response.text || "").trim());
    res.json(parsedData);
  } catch (error: any) {
    console.error("Error in parse-email:", error);
    res.status(500).json({ error: error.message || "Failed to parse email content" });
  }
});

// 3. Autonomous Task Planner & Execution Plan
app.post("/api/autonomous-plan", async (req, res) => {
  try {
    const { goal } = req.body;
    if (!goal) {
      return res.status(400).json({ error: "Goal statement is required" });
    }

    const ai = getGeminiClient();
    const prompt = `
You are Taskora AI, an autonomous planning agent.
The user wants to accomplish this high-level goal: "${goal}".
Break down this goal into a robust, logical execution plan of 4 to 6 detailed sequential tasks.
For each task, define estimated hours needed, logical subtasks, and target dates.

Current Date is ${new Date().toISOString().split('T')[0]}.

Return a JSON object containing:
1. "tasks": An array of tasks where each contains:
   - "title": Action-oriented name of this phase or task
   - "description": Explanation of what needs to be done and why
   - "priority": "high", "medium", or "low"
   - "dueDate": Date string in "YYYY-MM-DD" format, staggered logically to meet the goal
   - "category": "Project Plan"
   - "timeAllocated": estimated hours (integer)
   - "subtasks": array of 2-4 subtask strings (simple checkboxes)
2. "guidance": A supportive, expert Markdown summary advice on how to successfully execute this project, avoid pitfalls, and maintain momentum.

Return ONLY the clean JSON structure.
`;

    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: prompt,
      config: {
        responseMimeType: "application/json"
      }
    });

    const parsedData = JSON.parse((response.text || "").trim());
    res.json(parsedData);
  } catch (error: any) {
    console.error("Error in autonomous-plan:", error);
    res.status(500).json({ error: error.message || "Failed to generate plan" });
  }
});

// 4. Personalized Recommendations
app.post("/api/recommend", async (req, res) => {
  try {
    const { tasks, habits, logs, role } = req.body;
    
    const ai = getGeminiClient();
    const prompt = `
You are Taskora AI, a proactive coach. Give highly personalized, context-aware productivity recommendations.
The user's role is: ${role || "general user"} (could be Student, Professional, or Entrepreneur).

Current State of Tasks:
${JSON.stringify(tasks || [], null, 2)}

Current Habits Status:
${JSON.stringify(habits || [], null, 2)}

Recent Performance Logs:
${JSON.stringify(logs || [], null, 2)}

Current Date is ${new Date().toISOString().split('T')[0]}.

Generate a personalized productivity coaching update in Markdown. Include:
1. An encouraging, professional opening greeting addressing their role.
2. **Analysis of Task Backlog**: Proactively point out high priority items coming up or overdue items.
3. **Habit Streak Reinforcement**: Praise active habits or gently call out habits that need focus.
4. **Actionable Scheduling Recommendations**: Suggest precise times today or tomorrow to focus on deep work versus administrative items.
5. **AI Proactive Micro-tip**: One high-impact focus tip specific to their role.

Keep the markdown professional, clean, motivating, and beautifully formatted (use bullet points and bolding).
`;

    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: prompt
    });

    res.json({ recommendation: response.text || "No recommendations available at this moment. Add some tasks and habits to get AI-powered insights!" });
  } catch (error: any) {
    console.error("Error in recommend:", error);
    res.status(500).json({ error: error.message || "Failed to generate recommendations" });
  }
});

// 5. Voice Enabled Companion
app.post("/api/voice-command", async (req, res) => {
  try {
    const { transcript } = req.body;
    if (!transcript) {
      return res.status(400).json({ error: "Transcript is required" });
    }

    const ai = getGeminiClient();
    const prompt = `
You are Taskora, a friendly, proactive voice-activated productivity companion.
The user spoke this transcript: "${transcript}".

Determine if they want to take an action (such as adding a task or event) or if they are asking for advice, a greeting, or planning.
Map this to a specific action type:
- "ADD_TASK" if they are requesting to add/create/do something (e.g., "Add study calculus tomorrow high priority", "I need to pay my internet bill by Monday")
- "ADD_EVENT" if they are scheduling a meeting/event/interview (e.g., "Schedule a meeting with Sarah on Wednesday at 2pm")
- "RECOMMEND" if they are asking for advice/status/how to do better (e.g., "How is my day looking?", "Give me some advice")
- "UNKNOWN" if it is just a friendly greeting, a query you cannot solve automatically, or general talking.

Return a JSON object containing:
1. "action": One of "ADD_TASK", "ADD_EVENT", "RECOMMEND", "UNKNOWN"
2. "responseMessage": A short, friendly, direct response (15-25 words max) written in natural spoken language. This text will be spoken out loud by the system to the user. E.g. "I've queued up that calculus task for tomorrow as high priority. Let's crush it!" or "Hi there! I'm ready to help you organize your deadlines. What are we planning next?"
3. "extractedData": An object with any fields you can extract:
   - "title": (for tasks/events) e.g. "Study Calculus" or "Meeting with Sarah"
   - "priority": "high", "medium", or "low" (default to "medium" if not specified)
   - "dueDate": Date in "YYYY-MM-DD" relative to today: ${new Date().toISOString().split('T')[0]}
   - "category": e.g. "School", "Work", "Finance", "Personal"
   - "time": e.g. "14:00"

Ensure you return ONLY a clean JSON object.
`;

    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: prompt,
      config: {
        responseMimeType: "application/json"
      }
    });

    const parsedData = JSON.parse((response.text || "").trim());
    res.json(parsedData);
  } catch (error: any) {
    console.error("Error in voice-command:", error);
    res.status(500).json({ error: error.message || "Failed to process voice command" });
  }
});

// 6. Generate Context-Aware Notifications (Actionable, Insights, Motivational)
app.post("/api/generate-notifications", async (req, res) => {
  try {
    const { tasks, habits, logs } = req.body;

    const ai = getGeminiClient();
    const prompt = `
You are Taskora AI, an intelligent, highly proactive personal productivity companion.
Analyze the user's current lists of tasks, habits, and recent logs to generate EXACTLY 3 distinct, high-impact alerts:

1. Alert Category: "actionable"
   - Requirement: Look at active, incomplete tasks. Identify one task (especially one due soon or high priority). Replace a passive reminder (e.g., "Assignment due tomorrow") with an extremely encouraging, highly actionable alert. Suggest starting a focus session on it now.
   - Example style: "Your assignment is due tomorrow. Starting now gives you enough time to finish comfortably. Begin a 45-minute focus session?"
   - You MUST include the correct string "taskId" for this task in the JSON response so the app can link the action buttons.
   - You MUST include an "actions" list for this alert, which contains exactly these 3 action buttons:
     - Label: "Start Now", ActionType: "start_focus", TaskId: [selected taskId]
     - Label: "Reschedule", ActionType: "reschedule", TaskId: [selected taskId]
     - Label: "Break into Smaller Tasks", ActionType: "break_tasks", TaskId: [selected taskId]

2. Alert Category: "insight"
   - Requirement: Provide an intelligent, statistics-focused alert predicting risks or highlighting trends based on progress (e.g. risk of missing project deadlines, completion rates, or habits consistency). Make it sound smart and objective.
   - Example style: "Based on your recent progress, you're at risk of missing your ML project. Completing it tonight reduces the risk by 48%."
   - If there are no tasks, mention that setting targets reduces friction by 35%.

3. Alert Category: "motivational"
   - Requirement: Provide a super encouraging, dopamine-boosting alert based on habit streaks, completed tasks, or productivity scores.
   - Example style: "You're just one task away from a 7-day productivity streak. Let's finish your day strong!"
   - If no tasks are active, motivate them to take a first step today.

Current Date is ${new Date().toISOString().split("T")[0]}.

User Data:
- Tasks: ${JSON.stringify(tasks || [], null, 2)}
- Habits: ${JSON.stringify(habits || [], null, 2)}
- Logs: ${JSON.stringify(logs || [], null, 2)}

Return a JSON object containing:
- "notifications": An array of exactly 3 objects. Each object must have:
  - "title": Clean, professional, short title (e.g., "Focus Deep Dive 🎯", "Urgency Risk Alert ⚠️", "Streaks & Milestones 🏆")
  - "description": The personalized, context-aware notification message.
  - "type": "actionable", "warning" (for insights), or "success" (for motivational)
  - "taskId": string ID of the task this notification relates to (or null if none)
  - "actions": array of action objects (defined above, ONLY for "actionable" category)

Ensure you return ONLY a clean JSON object. Do not include markdown code fence formatting (like \`\`\`json) in the response. Return the raw JSON structure directly.
`;

    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: prompt,
      config: {
        responseMimeType: "application/json"
      }
    });

    const parsedData = JSON.parse((response.text || "").trim());
    res.json(parsedData);
  } catch (error: any) {
    console.error("Error in generate-notifications:", error);
    res.status(500).json({ error: error.message || "Failed to generate smart notifications" });
  }
});

// -------------------------------------------------------------------
// Vite and Static Assets Serving
// -------------------------------------------------------------------
async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    // Development Mode
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    // Production Mode
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Taskora Express Server running on port ${PORT}`);
  });
}

startServer();
