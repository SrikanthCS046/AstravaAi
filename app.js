// app.js
  const express = require('express');
  const app = express();
  const path = require("path");
  const axios = require("axios");
  require("dotenv").config();

  const mongoose = require("mongoose");
  const Session = require("./models/Session");
  const User = require("./models/User");
  const FocusSession = require("./models/FocusSession");
  const LearningPath = require("./models/LearningPath");

  const Consistency = require('./models/Consistency');
  const Competition = require('./models/Competition');
  const Submission = require('./models/Submission');
  const LeaderEntry = require('./models/LeaderEntry');

  
  const nodemailer = require('nodemailer');

  app.use(async (req, res, next) => {
    try {

      let user = await User.findOne();

      const defaultEmail =
        process.env.FROM_EMAIL || "srikanth@example.com";

      if (!user) {
        user = new User({
          name: "Srikanth",
          email: defaultEmail
        });

        await user.save();
        console.log(" Default user created");
      }

      if (!user.email) {
        user.email = defaultEmail;
        await user.save();
        console.log("Email added to existing user:", defaultEmail);
      }

      req.user = user;
      next();

    } catch (err) {
      console.error("User middleware error:", err);
      next(err);
    }
  });





  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    secure: Number(process.env.SMTP_PORT) === 465,
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS
    },
  
    tls: { rejectUnauthorized: true }
  });

  transporter.verify().then(() => {
    console.log('SMTP transporter ready');
  }).catch(err => {
    console.error('SMTP transporter verify failed — check SMTP env vars', err.message || err);
  });

  async function sendEmail(to, subject, html) {
    try {
      const info = await transporter.sendMail({
        from: `"Astrava AI" <${process.env.FROM_EMAIL}>`,
        to,
        subject,
        html
      });
      console.log('Email sent:', info.messageId || info);
      return info;
    } catch (err) {
      console.error('Email send failed', err && err.message ? err.message : err);
      throw err; 
    }
  }

  // ── Generate competition questions with AI ──
  async function generateCompetitionQuestions(topic, count = 7) {
    const prompt = `You are an expert technical interviewer and exam setter.

Generate exactly ${count} challenging questions on the topic: "${topic}"

Mix question types across:
- Core concept understanding
- Real-world application / scenario-based
- Common interview questions (FAANG-style)
- Previous-year exam style (GATE, competitive coding, etc.)
- Debugging / problem-solving
- Best practices / tradeoffs

Return ONLY valid JSON — no markdown, no explanation, no extra text:
{
  "questions": [
    {
      "id": "q1",
      "question": "Full question text here",
      "type": "open",
      "difficulty": "medium",
      "hint": "Brief hint (one line)",
      "maxScore": 10
    }
  ]
}

Rules:
- type is always "open" (free-text answers)
- difficulty: mix of easy (2), medium (3), hard (2)
- maxScore: easy=8, medium=10, hard=15
- Questions must be specific, not vague
- Include code snippets in questions where relevant (as plain text)
- Cover breadth of the topic — don't repeat same subtopic
`;

    const resp = await axios.post(GROQ_API_URL, {
      model: 'llama-3.3-70b-versatile',
      messages: [
        { role: 'system', content: 'You are a JSON-only question generator. Output valid JSON exclusively. No markdown.' },
        { role: 'user', content: prompt }
      ],
      temperature: 0.5,
      max_tokens: 3000
    }, { headers: { Authorization: `Bearer ${process.env.GROQ_API_KEY}`, 'Content-Type': 'application/json' } });

    const raw = resp.data.choices[0].message.content.trim()
      .replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
    const parsed = JSON.parse(raw);
    return parsed.questions || [];
  }


  const fs = require("fs").promises;
  const multer = require("multer");
  const upload = multer({ dest: path.join(__dirname, "uploads") });

  const pdfParse = require("pdf-parse");
  const Tesseract = require("tesseract.js");

  app.set("views", path.join(__dirname, "views"));
  app.set("view engine", "ejs");

  app.use(express.static(path.join(__dirname, "public")));
  app.use(express.json());
  app.use('/uploads', express.static(path.join(__dirname, 'uploads')));


  const PORT = process.env.PORT || 8080;
  const GROQ_API_URL = "https://api.groq.com/openai/v1/chat/completions";
  const HF_IMAGE_API =
    "https://router.huggingface.co/hf-inference/models/stabilityai/stable-diffusion-xl-base-1.0";

  async function startServer(){
    try {
      if (!process.env.MONGODB_URI) {
        console.warn("MONGODB_URI not set - defaulting to local mongodb://127.0.0.1:27017/astrava");
        process.env.MONGODB_URI = "mongodb://127.0.0.1:27017/astrava";
      }
      await mongoose.connect(process.env.MONGODB_URI);
      console.log("✅ Connected to Local MongoDB");
      app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
    } catch (err) {
      console.error(" MongoDB connection error:", err);
      process.exit(1);
    }
  }
  startServer();


  app.post("/sessions", async (req, res) => {
    try {
      const { id, title, style, messages } = req.body;

      if (!title || !Array.isArray(messages)) {
        return res.status(400).json({ error: "title and messages[] are required" });
      }

      if (id) {
        const updated = await Session.findByIdAndUpdate(id, { title, style, messages }, { new: true });
        if (!updated) return res.status(404).json({ error: "Session not found to update" });
        return res.json({ session: updated });
      } else {
        const s = new Session({ title, style, messages });
        await s.save();
        return res.json({ session: s });
      }
    } catch (err) {
      console.error(" /sessions save error:", err);
      res.status(500).json({ error: "Failed to save session" });
    }
  });

  app.get("/sessions", async (req, res) => {
    try {
      const sessions = await Session.find().sort({ createdAt: -1 }).limit(200);
      res.json({ sessions });
    } catch (err) {
      console.error(" /sessions fetch error:", err);
      res.status(500).json({ error: "Failed to fetch sessions" });
    }
  });

  app.get("/sessions/:id", async (req, res) => {
    try {
      const session = await Session.findById(req.params.id);
      if (!session) return res.status(404).json({ error: "Session not found" });
      res.json({ session });
    } catch (err) {
      console.error(" /sessions/:id error:", err);
      res.status(500).json({ error: "Session not found" });
    }
  });

  app.delete("/sessions/:id", async (req, res) => {
    try {
      await Session.findByIdAndDelete(req.params.id);
      res.json({ success: true });
    } catch (err) {
      console.error("/sessions delete error:", err);
      res.status(500).json({ error: "Delete failed" });
    }
  });



  
  // Learning Path Routes
  app.post("/learning-path/create", async (req, res) => {
    try {
      const { topic, level, timePerDay, learningStyle } = req.body;

      const aiPrompt = `
  Create a personalized learning roadmap.

  Include:

  Daily tasks
  Resources
  Videos
  Articles
  Practice exercises
  Mini projects
  Quizzes

  Format as:

  Day 1
  Task
  Resource
  Exercise

  Day 2
  Task
  Resource
  Exercise

  Topic: ${topic}
  Level: ${level}
  Time available per day: ${timePerDay}
  Preferred learning style: ${learningStyle}

  Break into:
  1. Beginner stage
  2. Intermediate stage
  3. Advanced stage

  Include:
  - Weekly structure
  - Mini challenges
  - Small quizzes
  - Projects

  Make it structured and motivating.
  `;

      const response = await axios.post(GROQ_API_URL, {
        model: "llama-3.3-70b-versatile",
        messages: [
          { role: "system", content: "You are an elite AI learning architect." },
          { role: "user", content: aiPrompt }
        ],
        temperature: 0.3,
        max_tokens: 2000
      }, {
        headers: {
          Authorization: `Bearer ${process.env.GROQ_API_KEY}`,
          "Content-Type": "application/json"
        }
      });

      const roadmap = response.data.choices[0].message.content;

      const newPath = new LearningPath({
        user: req.user._id,
        topic,
        level,
        hoursPerDay: hoursPerDay,
        timePerDay: Math.round(hoursPerDay * 60),
        learningStyle,
        roadmap
      });

      await newPath.save();

      res.json({ path: newPath });

    } catch (err) {
      console.error("Learning path error:", err);
      res.status(500).json({ error: "Failed to create learning path" });
    }
  });

  app.get("/learning-path", async (req, res) => {
    const paths = await LearningPath.find({ user: req.user._id });
    res.json({ paths });
  });


  app.get('/learning-path/:id', async (req, res) => {
    try {
      const lp = await LearningPath.findById(req.params.id).lean();
      if (!lp) return res.status(404).json({ ok: false, error: 'path not found' });
      // normalize for client: ensure hoursPerDay exists
      lp.hoursPerDay = lp.hoursPerDay || (lp.timePerDay ? (Number(lp.timePerDay) / 60) : 0.5);
      res.json({ ok: true, path: lp });
    } catch (err) {
      console.error('GET /learning-path/:id error', err);
      res.status(500).json({ ok: false, error: 'server error' });
    }
  });




  // ══════════════════════════════════════════════════
  //  LEARNING PATH v2  (Course / Guide / Roadmap)
  // ══════════════════════════════════════════════════

  // GET  /learning-path-home  ── render the course generator page
  app.get('/learning-path-home', async (req, res) => {
    try {
      const paths = await LearningPath.find({ user: req.user._id })
        .sort({ createdAt: -1 }).limit(20).lean();
      res.render('learning_path_home', { paths, user: req.user });
    } catch (err) {
      console.error('GET /learning-path-home', err);
      res.status(500).send('Error');
    }
  });

  // POST /learning-path/generate-course  ── AI builds module+lesson structure (titles only)
  app.post('/learning-path/generate-course', async (req, res) => {
    try {
      const { topic, format = 'course', level = 'Beginner', extraAnswers = '' } = req.body;
      if (!topic) return res.status(400).json({ ok: false, error: 'topic required' });

      const formatHints = {
        course:  'a structured course with 5-8 modules, each with 4-6 lessons',
        guide:   'a practical step-by-step guide with 4-6 sections, each with 3-5 lessons',
        roadmap: 'a comprehensive roadmap with 6-10 milestone phases, each with 3-5 topics'
      };

      const prompt = `
  You are an expert curriculum designer. Create ${formatHints[format] || formatHints.course} for the topic: "${topic}" at ${level} level.
  ${extraAnswers ? `Additional learner context: ${extraAnswers}` : ''}

  Return ONLY valid JSON (no markdown, no extra text) in this exact shape:
  {
    "courseTitle": "Full descriptive title here",
    "modules": [
      {
        "moduleId": "m1",
        "title": "Module title here",
        "lessons": [
          { "lessonId": "m1l1", "title": "Lesson title here" }
        ]
      }
    ]
  }
  Keep lesson titles concise (< 70 chars). Make them practical and progressive.`;

      const resp = await axios.post(GROQ_API_URL, {
        model: 'llama-3.3-70b-versatile',
        messages: [
          { role: 'system', content: 'You are a JSON-only curriculum designer. Output valid JSON exclusively.' },
          { role: 'user', content: prompt }
        ],
        temperature: 0.3,
        max_tokens: 3000
      }, { headers: { Authorization: `Bearer ${process.env.GROQ_API_KEY}`, 'Content-Type': 'application/json' } });

      const raw = resp.data.choices[0].message.content.trim();
      const cleaned = raw.replace(/^```(?:json)?/i, '').replace(/```$/,'').trim();
      const parsed = JSON.parse(cleaned);

      const lp = new LearningPath({
        user:        req.user._id,
        topic,
        level,
        format,
        courseTitle: parsed.courseTitle || topic,
        modules:     parsed.modules || [],
        days:        (parsed.modules || []).reduce((s, m) => s + (m.lessons || []).length, 0),
        roadmap:     '',
        tasks:       []
      });
      await lp.save();

      res.json({ ok: true, id: lp._id, format: lp.format });
    } catch (err) {
      console.error('POST /learning-path/generate-course', err.response?.data || err.message);
      res.status(500).json({ ok: false, error: 'Generation failed' });
    }
  });

  // GET /learning-path-roadmap/:id  ── render the roadmap visual
  app.get('/learning-path-roadmap/:id', async (req, res) => {
    try {
      const lp = await LearningPath.findById(req.params.id);
      if (!lp) return res.status(404).send('Learning path not found');
      res.render('learning_path_roadmap', { learningPath: lp });
    } catch (err) {
      console.error('GET /learning-path-roadmap/:id', err);
      res.status(500).send('Error loading roadmap');
    }
  });

  // GET /learning-path-course/:id  ── render the full course UI
  app.get('/learning-path-course/:id', async (req, res) => {
    try {
      const lp = await LearningPath.findById(req.params.id).lean();
      if (!lp) return res.status(404).send('Course not found');

      // compute total lessons and completed
      let totalLessons = 0, completedLessons = 0;
      (lp.modules || []).forEach(m => {
        (m.lessons || []).forEach(l => {
          totalLessons++;
          if (l.done) completedLessons++;
        });
      });

      res.render('learning_path_course', {
        path: lp,
        user: req.user,
        totalLessons,
        completedLessons
      });
    } catch (err) {
      console.error('GET /learning-path-course/:id', err);
      res.status(500).send('Error loading course');
    }
  });

  // GET /learning-path/:id/lesson/:lessonId  ── generate + return lesson content (cached)
  app.get('/learning-path/:id/lesson/:lessonId', async (req, res) => {
    try {
      const lp = await LearningPath.findById(req.params.id);
      if (!lp) return res.status(404).json({ ok: false, error: 'path not found' });

      let lesson = null;
      let parentModule = null;
      for (const mod of lp.modules) {
        const found = mod.lessons.find(l => l.lessonId === req.params.lessonId);
        if (found) { lesson = found; parentModule = mod; break; }
      }
      if (!lesson) return res.status(404).json({ ok: false, error: 'lesson not found' });

      // If already generated, return cached content
      if (lesson.content && lesson.content.length > 100) {
        return res.json({ ok: true, lesson, moduleName: parentModule.title });
      }

      // Generate lesson content + 4 suggested questions
      const contentPrompt = `
  Write a detailed, engaging lesson for:
  Course Topic: "${lp.topic}" (${lp.level})
  Module: "${parentModule.title}"
  Lesson: "${lesson.title}"

  Use clear Markdown with:
  - An opening paragraph (2-3 sentences context)
  - 2-4 subheadings (##) with explanations
  - Code examples in fenced blocks where relevant
  - Bullet lists for key points
  - A "Summary" section at the end
  - Target length: 400-700 words

  After the lesson markdown, append EXACTLY this separator on its own line:
  ---QUESTIONS---
  Then list exactly 4 questions a student might ask about this lesson (one per line, no numbering).`;

      const resp = await axios.post(GROQ_API_URL, {
        model: 'llama-3.1-8b-instant',
        messages: [
          { role: 'system', content: 'You are an expert technical educator. Write clear, practical lessons in Markdown.' },
          { role: 'user', content: contentPrompt }
        ],
        temperature: 0.3,
        max_tokens: 2000
      }, { headers: { Authorization: `Bearer ${process.env.GROQ_API_KEY}`, 'Content-Type': 'application/json' } });

      const full = resp.data.choices[0].message.content || '';
      const parts = full.split('---QUESTIONS---');
      const content = (parts[0] || '').trim();
      const questions = (parts[1] || '').trim().split('\n').map(q => q.trim()).filter(q => q.length > 5).slice(0, 4);

      // Cache in DB
      lesson.content = content;
      lesson.suggestedQuestions = questions;
      await lp.save();

      res.json({ ok: true, lesson: { ...lesson.toObject?.() || lesson, content, suggestedQuestions: questions }, moduleName: parentModule.title });
    } catch (err) {
      console.error('GET lesson content error', err.response?.data || err.message);
      res.status(500).json({ ok: false, error: 'Failed to generate lesson' });
    }
  });

  // POST /learning-path/:id/lesson/:lessonId/done  ── mark lesson complete / undo
  app.post('/learning-path/:id/lesson/:lessonId/done', async (req, res) => {
    try {
      const { done = true } = req.body;
      const lp = await LearningPath.findById(req.params.id);
      if (!lp) return res.status(404).json({ ok: false });

      let found = false;
      for (const mod of lp.modules) {
        const lesson = mod.lessons.find(l => l.lessonId === req.params.lessonId);
        if (lesson) {
          lesson.done  = done;
          lesson.doneAt = done ? new Date() : null;
          found = true;
          break;
        }
      }
      if (!found) return res.status(404).json({ ok: false, error: 'lesson not found' });

      await lp.save();

      // count completed for percentage
      let total = 0, completed = 0;
      lp.modules.forEach(m => m.lessons.forEach(l => { total++; if (l.done) completed++; }));
      const pct = total ? Math.round(completed / total * 100) : 0;

      res.json({ ok: true, pct, completed, total });
    } catch (err) {
      console.error('POST lesson done error', err);
      res.status(500).json({ ok: false, error: 'save failed' });
    }
  });

  // ══════════════════════════════════════════════════
  //  QUIZ  routes
  // ══════════════════════════════════════════════════

  // GET /learning-path-quiz  ── render quiz home
  app.get('/learning-path-quiz', (req, res) => {
    res.render('learning_path_quiz', { user: req.user });
  });

  // POST /learning-path/quiz/generate  ── generate quiz questions
  app.post('/learning-path/quiz/generate', async (req, res) => {
    try {
      const { topic, format = 'multi-choice', count = 10, extraContext = '' } = req.body;
      if (!topic) return res.status(400).json({ ok: false, error: 'topic required' });

      const formatInstr = {
        'multi-choice': `Generate ${count} multiple-choice questions. Each question has exactly 4 options (A-D) and one correct answer.`,
        'open-ended':   `Generate ${count} open-ended questions that require a written explanation.`,
        'mixed':        `Generate ${Math.ceil(count/2)} multiple-choice and ${Math.floor(count/2)} open-ended questions.`
      };

      const prompt = `
  ${formatInstr[format] || formatInstr['multi-choice']}
  Topic: "${topic}"
  ${extraContext ? `Additional context: ${extraContext}` : ''}
  Difficulty: varied (easy, medium, hard mix)

  Return ONLY valid JSON, no markdown fences:
  {
    "quizTitle": "title here",
    "questions": [
      {
        "id": "q1",
        "type": "multi-choice",
        "question": "question text",
        "options": ["A. ...", "B. ...", "C. ...", "D. ..."],
        "correctIndex": 2,
        "explanation": "why this is correct"
      },
      {
        "id": "q2",
        "type": "open-ended",
        "question": "question text",
        "modelAnswer": "ideal answer"
      }
    ]
  }`;

      const resp = await axios.post(GROQ_API_URL, {
        model: 'llama-3.3-70b-versatile',
        messages: [
          { role: 'system', content: 'You are a quiz generator. Output valid JSON only.' },
          { role: 'user',   content: prompt }
        ],
        temperature: 0.4,
        max_tokens: 3000
      }, { headers: { Authorization: `Bearer ${process.env.GROQ_API_KEY}`, 'Content-Type': 'application/json' } });

      const raw = resp.data.choices[0].message.content.trim()
        .replace(/^```(?:json)?/i,'').replace(/```$/,'').trim();
      const data = JSON.parse(raw);

      res.json({ ok: true, ...data });
    } catch (err) {
      console.error('POST /quiz/generate', err.response?.data || err.message);
      res.status(500).json({ ok: false, error: 'Quiz generation failed' });
    }
  });


  /* ----------------
    GROQ /ask route with refined prompt 
    ---------------- */

  function buildSystemInstruction(style = "readwrite") {
    if (style === "auditory") {
      return `
  You are Astrava AI — a conversational voice tutor.

  Speak naturally like a teacher.
  Use short, clear sentences.
  Avoid heavy formatting.
  Explain step-by-step verbally.
  Keep tone friendly and engaging.
  `;
    }

    return `
  You are Astrava AI — a modern, visually engaging educational assistant.

  Format every answer in clean Markdown using:

  ### 🔹 Short Definition
  2–3 clear sentences.

  ### 🧠 Intuition
  Simple real-world explanation.

  ### 🛠 Step-by-step Breakdown
  Numbered steps with plain text math (NO LaTeX).

  ### 🎯 Worked Example
  Clear calculation.

  ### ⚡ Quick Takeaways
  Bullet points with strong keywords.
  `;
  }

  app.post("/ask", async (req, res) => {
    try {
      const { message, style, fileText, fileName } = req.body;

      const systemInstruction = buildSystemInstruction(style);

      // Compose user prompt: include file text if present
      let userPrompt = `Learning style: ${style || 'readwrite'}.\n\n`;
      if (fileName) {
        userPrompt += `Attached file: ${fileName}\nExtracted text:\n${fileText || '[no extracted text]'}\n\n`;
      }
      userPrompt += `User question: ${message}\n`;

      const payload = {
        model: "llama-3.1-8b-instant",
        messages: [
          { role: "system", content: systemInstruction },
          { role: "user", content: userPrompt }
        ],
        temperature: 0.2,
        max_tokens: 1800
      };

      const response = await axios.post(GROQ_API_URL, payload, {
        headers: {
          "Authorization": `Bearer ${process.env.GROQ_API_KEY}`,
          "Content-Type": "application/json"
        }
      });

      const aiMessage = response.data.choices?.[0]?.message?.content;
      if (!aiMessage) throw new Error("No AI reply");

      res.json({ reply: aiMessage });
    } catch (err) {
      console.error("/ask error:", err.response?.data || err.message || err);
      res.status(500).json({ error: "AI request failed" });
    }
  });

  /* ----------------
    Upload route: accept a PDF or image and produce an AI reply referencing extracted text
    ---------------- */

  app.post("/upload", upload.single('file'), async (req, res) => {
    const file = req.file;
    const style = req.body.style || 'readwrite';
    const message = req.body.message || ''; // optional user question about the file

    if (!file) return res.status(400).json({ error: "No file uploaded" });

    try {
      const ext = path.extname(file.originalname).toLowerCase();
      let extractedText = '';

      if (ext === '.pdf' || file.mimetype === 'application/pdf') {
        // PDF text extraction
        const data = await fs.readFile(file.path);
        const parsed = await pdfParse(data);
        extractedText = (parsed && parsed.text) ? parsed.text : '';
      } else if (file.mimetype && file.mimetype.startsWith('image')) {
        // Image OCR (Tesseract)
        try {
          const result = await Tesseract.recognize(file.path, 'eng', { logger: m => {/* optional progress */} });
          extractedText = result?.data?.text || '';
        } catch (ocrErr) {
          console.warn('OCR failed', ocrErr);
          extractedText = ''; // fallback to empty
        }
      } else {
        // Other types - try to read as text
        try {
          const data = await fs.readFile(file.path, 'utf8');
          extractedText = data.slice(0, 100000); // safety cap
        } catch (readErr) {
          extractedText = '';
        }
      }

      // Build prompt for the AI. If the user provided a question, attach it; otherwise ask for summary + Q&A.
      let userPrompt = `Learning style: ${style}.\n\nAttached file: ${file.originalname}\n\nExtracted text (first 50k chars):\n${String(extractedText).slice(0, 50000)}\n\n`;
      if (message && message.trim()) {
        userPrompt += `User question about the file: ${message}\n`;
      } else {
        userPrompt += `No explicit question provided. Please: 1) give a short (3-4 sentence) summary of the document/image, 2) list 5 key takeaways, and 3) provide 5 possible student questions (with short answers) relevant to the file.`;
      }

      const systemInstruction = buildSystemInstruction();

      const payload = {
        model: "llama-3.3-70b-versatile",
        messages: [
          { role: "system", content: systemInstruction },
          { role: "user", content: userPrompt }
        ],
        temperature: 0.2,
        max_tokens: 1800
      };

      const response = await axios.post(GROQ_API_URL, payload, {
        headers: {
          "Authorization": `Bearer ${process.env.GROQ_API_KEY}`,
          "Content-Type": "application/json"
        }
      });

      const aiMessage = response.data.choices?.[0]?.message?.content;
      // cleanup uploaded file
      fs.unlink(file.path).catch(()=>{});

      if (!aiMessage) return res.status(500).json({ error: "No AI reply" });

      // Generate 3 suggested follow-up questions
      let suggestedQuestions = [];
      try {
        const qResp = await axios.post(GROQ_API_URL, {
          model: 'llama-3.1-8b-instant',
          messages: [
            { role: 'system', content: 'Generate exactly 3 short, specific follow-up questions a student might ask about this document. Return ONLY a JSON array of 3 strings, no markdown, no explanation.' },
            { role: 'user', content: `Document: ${file.originalname}\nContent preview: ${String(extractedText).slice(0, 500)}` }
          ],
          temperature: 0.4,
          max_tokens: 200
        }, { headers: { Authorization: `Bearer ${process.env.GROQ_API_KEY}`, 'Content-Type': 'application/json' } });

        const raw = qResp.data.choices[0].message.content.trim().replace(/^```(?:json)?/i,'').replace(/```$/,'').trim();
        suggestedQuestions = JSON.parse(raw);
        if (!Array.isArray(suggestedQuestions)) suggestedQuestions = [];
      } catch(e) { suggestedQuestions = []; }

      res.json({ reply: aiMessage, suggestedQuestions, fileName: file.originalname, pageCount: extractedText ? Math.ceil(extractedText.length / 3000) : 1 });
    } catch (err) {
      console.error(" /upload error:", err.response?.data || err.message || err);
      // attempt cleanup
      if (file && file.path) fs.unlink(file.path).catch(()=>{});
      res.status(500).json({ error: "Upload processing failed" });
    }
  });

  //consistency streak feature 

  // ----------------
  // Focus session routes
  // ----------------

  app.post("/focus/start", async (req, res) => {
    try {
      const focus = new FocusSession({
        user: req.user._id,
        start: new Date()
      });

      await focus.save();
      res.json({ focusId: focus._id });

    } catch (err) {
      console.error("Focus start error:", err);
      res.status(500).json({ error: "Failed to start focus session" });
    }
    console.log("Starting focus for user:", req.user._id);
  });

  app.post("/focus/end", async (req, res) => {
    try {
      const { focusId } = req.body;

      const focus = await FocusSession.findById(focusId);
      if (!focus) return res.status(404).json({ error: "Focus not found" });

      focus.end = new Date();
      focus.minutes = Math.round((focus.end - focus.start) / 60000);

      await focus.save();

      res.json({ minutes: focus.minutes });

    } catch (err) {
      console.error("Focus end error:", err);
      res.status(500).json({ error: "Failed to end focus session" });
    }
    console.log("Ending focus:", focusId);
  });
  // Streaks API (compute current week progress + recent history)
  // ----------------
  // Helper used both here and /focus/active
  function computeSessionMinutes(ss) {
    // prefer stored minutes if available
    if (typeof ss.minutes === 'number' && !isNaN(ss.minutes)) return ss.minutes;
    const start = new Date(ss.start).getTime();
    const end = ss.end ? new Date(ss.end).getTime() : Date.now();
    const minutes = Math.round((end - start) / 60000);
    return Math.max(0, minutes);
  }

  app.get("/focus/active", async (req, res) => {
    try {
      const active = await FocusSession.findOne({
        user: req.user._id,
        end: { $exists: false }
      }).sort({ start: -1 }).lean();

      if (!active) return res.json({ active: null });

      const minutesSoFar = computeSessionMinutes(active);

      return res.json({
        active: {
          _id: active._id,
          start: active.start,
          minutesSoFar
        }
      });
    } catch (err) {
      console.error(" /focus/active error:", err);
      res.status(500).json({ error: "Failed to fetch active focus" });
    }
  });

  app.get("/api/streaks", async (req, res) => {
    try {
      const user = req.user;
      if (!user) return res.status(400).json({ error: "No user" });

      const weeklyTargetDays = user.weeklyTargetDays || 5;
      const minMinutesPerDay = user.minMinutesPerDay || 25;

      function startOfWeek(date) {
        const d = new Date(date);
        const day = (d.getDay() + 6) % 7; // monday=0
        d.setHours(0,0,0,0);
        d.setDate(d.getDate() - day);
        return d;
      }

      const now = new Date();
      const currentWeekStart = startOfWeek(now);

      // fetch sessions for last 8 weeks
      const weeksToFetch = 8;
      const earliest = new Date(currentWeekStart);
      earliest.setDate(earliest.getDate() - (7 * (weeksToFetch - 1)));
      const weekEnd = new Date(currentWeekStart);
      weekEnd.setDate(weekEnd.getDate() + 7);

      const sessions = await FocusSession.find({
        user: user._id,
        start: { $gte: earliest, $lt: weekEnd }
      }).lean();

      // group by local date string
      const sessionsByDate = {};
      sessions.forEach(s => {
        const d = new Date(s.start);
        // Use server local date key (yyyy-mm-dd)
        const key = d.getFullYear() + "-" + (d.getMonth()+1).toString().padStart(2,'0') + "-" + d.getDate().toString().padStart(2,'0');
        sessionsByDate[key] = sessionsByDate[key] || [];
        sessionsByDate[key].push(s);
      });

      function computeWeekData(weekStartDate) {
        const days = [];
        let daysCompleted = 0;
        for (let i = 0; i < 7; i++) {
          const d = new Date(weekStartDate);
          d.setDate(d.getDate() + i);
          const key = d.getFullYear() + "-" + (d.getMonth()+1).toString().padStart(2,'0') + "-" + d.getDate().toString().padStart(2,'0');
          const daySessions = sessionsByDate[key] || [];

          // compute minutes per session, falling back to active duration if minutes missing
          const totalMinutes = daySessions.reduce((sum, ss) => sum + computeSessionMinutes(ss), 0);

          const met = totalMinutes >= minMinutesPerDay;
          days.push({ date: key, totalMinutes, met });
          if (met) daysCompleted++;
        }
        return { weekStart: weekStartDate.toISOString(), days, daysCompleted, metWeek: daysCompleted >= weeklyTargetDays };
      }

      const history = [];
      for (let w = weeksToFetch - 1; w >= 0; w--) {
        const wk = new Date(currentWeekStart);
        wk.setDate(wk.getDate() - (7 * w));
        history.push(computeWeekData(wk));
      }

      const currentWeekInfo = history[history.length - 1];

      // rolling weeks count
      let rollingWeeks = 0;
      for (let i = history.length - 1; i >= 0; i--) {
        if (history[i].metWeek) rollingWeeks++;
        else break;
      }

      const graceLeft = typeof user.graceLeft === "number" ? user.graceLeft : 0;

      res.json({
        currentWeekStart: currentWeekStart.toISOString(),
        currentWeek: {
          daysCompleted: currentWeekInfo.daysCompleted,
          weeklyTargetDays,
          minMinutesPerDay,
          days: currentWeekInfo.days.map(d => ({ date: d.date, met: d.met, minutes: d.totalMinutes }))
        },
        rollingWeeks,
        weeklyHistory: history.map(h => ({ weekStart: h.weekStart, daysCompleted: h.daysCompleted, metWeek: h.metWeek })),
        graceLeft
      });
    } catch (err) {
      console.error(" /api/streaks error:", err);
      res.status(500).json({ error: "Failed to compute streaks" });
    }
  });

  // ══════════════════════════════════════════════════
  //  ACHIEVEMENTS API  — computes all badge progress
  // ══════════════════════════════════════════════════
  app.get('/api/achievements', async (req, res) => {
    try {
      const userId = req.user._id;

      // 1) All consistency entries ever
      const allEntries = await Consistency.find({ user: userId }).sort({ date: 1 }).lean();

      // 2) Total completed days (lifetime)
      const totalDays = allEntries.filter(e =>
        e.status === 'completed' || e.status === 'proof'
      ).length;

      // 3) Total focus sessions completed
      const totalSessions = await FocusSession.countDocuments({
        user: userId,
        end: { $exists: true }
      });

      // 4) Current streak (consecutive days ending today)
      const byDate = {};
      allEntries.forEach(e => {
        byDate[new Date(e.date).toDateString()] = e;
      });
      let currentStreak = 0;
      let cursor = new Date();
      cursor.setHours(0, 0, 0, 0);
      while (true) {
        const e = byDate[cursor.toDateString()];
        if (e && (e.status === 'completed' || e.status === 'proof')) {
          currentStreak++;
          cursor.setDate(cursor.getDate() - 1);
        } else break;
      }

      // 5) Best streak ever
      let bestStreak = 0, runStreak = 0;
      let lastDate = null;
      allEntries.forEach(e => {
        const d = new Date(e.date);
        if (!lastDate) {
          runStreak = (e.status === 'completed' || e.status === 'proof') ? 1 : 0;
        } else {
          const diff = Math.round((d - lastDate) / 86400000);
          if (diff === 1 && (e.status === 'completed' || e.status === 'proof')) runStreak++;
          else runStreak = (e.status === 'completed' || e.status === 'proof') ? 1 : 0;
        }
        lastDate = d;
        if (runStreak > bestStreak) bestStreak = runStreak;
      });

      // 6) Completed learning paths (all lessons done)
      const paths = await LearningPath.find({ user: userId }).lean();
      let completedTopics = 0;
      let totalLessonsCompleted = 0;
      paths.forEach(p => {
        let total = 0, done = 0;
        (p.modules || []).forEach(m => {
          (m.lessons || []).forEach(l => { total++; if (l.done) done++; });
        });
        if (total > 0 && done === total) completedTopics++;
        totalLessonsCompleted += done;
        // also count completedTodos for old-style paths
        totalLessonsCompleted += (p.completedTodos || []).length;
      });

      // 7) Weekly streak (met last 4 consecutive weeks)
      // reuse streaks endpoint logic inline — simplified
      const weeklyTargetDays = req.user.weeklyTargetDays || 5;
      const minMins = req.user.minMinutesPerDay || 25;
      const sessions8w = await FocusSession.find({
        user: userId,
        start: { $gte: new Date(Date.now() - 8 * 7 * 86400000) }
      }).lean();
      const minsByDate = {};
      sessions8w.forEach(s => {
        const key = new Date(s.start).toDateString();
        const mins = s.minutes || Math.round((((s.end ? new Date(s.end) : new Date()) - new Date(s.start)) / 60000));
        minsByDate[key] = (minsByDate[key] || 0) + Math.max(0, mins);
      });
      let weekStreak = 0;
      const today2 = new Date(); today2.setHours(0,0,0,0);
      const dow = (today2.getDay() + 6) % 7;
      let wkStart = new Date(today2); wkStart.setDate(wkStart.getDate() - dow);
      for (let w = 0; w < 8; w++) {
        let doneThisWeek = 0;
        for (let d = 0; d < 7; d++) {
          const day = new Date(wkStart); day.setDate(day.getDate() + d);
          if ((minsByDate[day.toDateString()] || 0) >= minMins) doneThisWeek++;
        }
        if (doneThisWeek >= weeklyTargetDays) weekStreak++;
        else break;
        wkStart.setDate(wkStart.getDate() - 7);
      }

      // ── Badge definitions (name, description, target, current, unit, icon emoji) ──
      const badges = [
        {
          key: 'consistent_learner',
          name: 'Consistent Learner',
          desc: 'Study for 7 days in a row',
          icon: '🔥',
          target: 7,
          current: Math.min(currentStreak, 7),
          unit: 'days',
          earned: currentStreak >= 7
        },
        {
          key: 'streak_superstar',
          name: 'Streak Superstar',
          desc: 'Reach your 1-week learning streak',
          icon: '⭐',
          target: 1,
          current: Math.min(weekStreak, 1),
          unit: 'week',
          earned: weekStreak >= 1
        },
        {
          key: 'deadline_dynamo',
          name: 'Deadline Dynamo',
          desc: 'Complete 1 topic before the deadline',
          icon: '⚡',
          target: 1,
          current: Math.min(completedTopics, 1),
          unit: 'topic',
          earned: completedTopics >= 1
        },
        {
          key: 'diligent_learner',
          name: 'Diligent Learner',
          desc: 'Complete 50 days of learning',
          icon: '📚',
          target: 50,
          current: Math.min(totalDays, 50),
          unit: 'days',
          earned: totalDays >= 50
        },
        {
          key: 'learning_champion',
          name: 'Learning Champion',
          desc: 'Complete 100 lessons',
          icon: '🏆',
          target: 100,
          current: Math.min(totalLessonsCompleted, 100),
          unit: 'lessons',
          earned: totalLessonsCompleted >= 100
        },
        {
          key: 'focus_master',
          name: 'Focus Master',
          desc: 'Complete 10 focus sessions',
          icon: '🎯',
          target: 10,
          current: Math.min(totalSessions, 10),
          unit: 'sessions',
          earned: totalSessions >= 10
        },
        {
          key: 'legendary_learner',
          name: 'Legendary Learner',
          desc: 'Achieve a 30-day learning streak',
          icon: '👑',
          target: 30,
          current: Math.min(bestStreak, 30),
          unit: 'days',
          earned: bestStreak >= 30
        },
        {
          key: 'week_warrior',
          name: 'Week Warrior',
          desc: 'Hit your weekly goal 4 weeks running',
          icon: '⚔️',
          target: 4,
          current: Math.min(weekStreak, 4),
          unit: 'weeks',
          earned: weekStreak >= 4
        }
      ];

      res.json({
        ok: true,
        badges,
        stats: { currentStreak, bestStreak, totalDays, totalSessions, completedTopics, totalLessonsCompleted, weekStreak }
      });
    } catch (err) {
      console.error('GET /api/achievements error', err);
      res.status(500).json({ ok: false, error: 'server error' });
    }
  });

  //image
  /* ----------------
    Visual Image Generation Route
  ---------------- */

  app.post("/generate-image", async (req, res) => {
    try {
      const { message } = req.body;

      if (!message) {
        return res.status(400).json({ error: "No prompt provided" });
      }

      const response = await axios({
        method: "POST",
        url: HF_IMAGE_API,
        headers: {
          Authorization: `Bearer ${process.env.HF_API_KEY}`,
          "Content-Type": "application/json",
          Accept: "image/png"   // ✅ THIS IS THE FIX
        },
        data: {
          inputs: message,
          options: { wait_for_model: true }
        },
        responseType: "arraybuffer"
      });

      const base64Image = Buffer.from(response.data).toString("base64");
      const imageData = `data:image/png;base64,${base64Image}`;

      res.json({ image: imageData });

    } catch (err) {
      if (err.response) {
        const errorText = Buffer.from(err.response.data).toString("utf8");
        console.error(" HuggingFace Error:", errorText);
      } else {
        console.error(" Image generation error:", err.message);
      }
      res.status(500).json({ error: "Image generation failed" });
    }
  });

  // ══════════════════════════════════════════════════
  //  VIDEO SEARCH — Visual Learning Mode
  //  Uses YouTube Data API v3 if key present,
  //  falls back to Groq AI-curated resource links
  // ══════════════════════════════════════════════════
  app.post('/search-videos', async (req, res) => {
    try {
      const { query, count = 6 } = req.body;
      if (!query) return res.status(400).json({ ok: false, error: 'query required' });

      // ── PATH 1: Real YouTube API ──────────────────────────────────
      if (process.env.YOUTUBE_API_KEY) {
        try {
          const ytResp = await axios.get('https://www.googleapis.com/youtube/v3/search', {
            params: {
              key: process.env.YOUTUBE_API_KEY,
              q: `${query} tutorial explained`,
              part: 'snippet',
              type: 'video',
              maxResults: count,
              videoCategoryId: '27',      // Education
              relevanceLanguage: 'en',
              safeSearch: 'moderate',
              order: 'relevance'
            }
          });

          const videos = ytResp.data.items.map(item => ({
            title: item.snippet.title,
            description: (item.snippet.description || '').slice(0, 130) + '…',
            thumbnail: item.snippet.thumbnails?.medium?.url
                    || item.snippet.thumbnails?.default?.url
                    || '',
            url: `https://www.youtube.com/watch?v=${item.id.videoId}`,
            channel: item.snippet.channelTitle,
            platform: 'YouTube',
            publishedAt: item.snippet.publishedAt
              ? new Date(item.snippet.publishedAt).getFullYear()
              : '',
            videoId: item.id.videoId
          }));

          return res.json({ ok: true, videos, source: 'youtube' });
        } catch (ytErr) {
          console.warn('YouTube API failed, falling back to AI curation:', ytErr.message);
          // fall through to Groq fallback below
        }
      }

      // ── PATH 2: Groq AI-curated resource suggestions ──────────────
      const prompt = `You are an expert educational resource curator.
For the learning topic: "${query}", recommend exactly ${count} high-quality video resources.

Return ONLY valid JSON — no markdown fences, no explanation:
{
  "videos": [
    {
      "title": "Exact or descriptive video title",
      "channel": "Real channel or creator name",
      "platform": "YouTube",
      "searchQuery": "optimized youtube search string",
      "description": "What this video teaches — 1-2 clear sentences",
      "duration": "~12 min",
      "type": "crash-course | deep-dive | tutorial | project | lecture",
      "level": "beginner | intermediate | advanced"
    }
  ]
}

Variety rules:
- Include 1 crash course (overview), 2 step-by-step tutorials, 1 project-based, 1 visual explainer, 1 advanced deep-dive
- Use real, well-known YouTube educators when possible (freeCodeCamp, Traversy Media, Fireship, 3Blue1Brown, MIT OCW, CS50, etc.)
- Make searchQuery highly specific so YouTube finds the right video
- All resources must be free and in English`;

      const resp = await axios.post(GROQ_API_URL, {
        model: 'llama-3.3-70b-versatile',
        messages: [
          { role: 'system', content: 'You are a JSON-only educational video curator. Return valid JSON exclusively.' },
          { role: 'user', content: prompt }
        ],
        temperature: 0.3,
        max_tokens: 1800
      }, {
        headers: {
          Authorization: `Bearer ${process.env.GROQ_API_KEY}`,
          'Content-Type': 'application/json'
        }
      });

      let rawText = resp.data.choices[0].message.content.trim();
      // Strip any markdown code fences (handles ```json ... ``` and variations)
      rawText = rawText.replace(/^```(?:json)?\s*/i, '').replace(/\s*```\s*$/i, '').trim();
      // Extract the JSON object even if surrounded by extra text
      const jsonStart = rawText.indexOf('{');
      const jsonEnd   = rawText.lastIndexOf('}');
      if (jsonStart !== -1 && jsonEnd !== -1 && jsonEnd > jsonStart) {
        rawText = rawText.slice(jsonStart, jsonEnd + 1);
      }
      let data;
      try {
        data = JSON.parse(rawText);
      } catch (parseErr) {
        console.error('/search-videos JSON parse failed. Raw:', rawText.slice(0, 300));
        return res.status(500).json({ ok: false, error: 'AI returned invalid JSON — please retry' });
      }

      // Build proper YouTube search URLs from the search query
      const videos = (data.videos || []).map((v, i) => ({
        title: v.title || `Video ${i + 1}`,
        channel: v.channel || 'Unknown',
        platform: v.platform || 'YouTube',
        description: v.description || '',
        duration: v.duration || '',
        type: v.type || 'tutorial',
        level: v.level || 'beginner',
        url: `https://www.youtube.com/results?search_query=${encodeURIComponent(v.searchQuery || v.title + ' ' + query)}`,
        thumbnail: '',         // no real thumbnail from AI path
        videoId: null
      }));

      return res.json({ ok: true, videos, source: 'ai-curated' });

    } catch (err) {
      console.error('/search-videos error:', err.response?.data || err.message);
      res.status(500).json({ ok: false, error: 'Video search failed' });
    }
  });





  // ---------- Add / Replace these blocks in your app.js ----------

  // 1) Render full Leadership page (open in a new tab)
  app.get('/leadership', async (req, res) => {
    try {
      // render a simple EJS page that will call /leadership/leaderboard for data
      return res.render('leadership', { user: req.user });
    } catch (err) {
      console.error('Render leadership page failed', err);
      res.status(500).send('Failed to load leadership page');
    }
  });

  // 2) Accept invite page (GET renders a page with an Accept button that POSTs to /leadership/accept)
  app.get('/leadership/accept', async (req, res) => {
    try {
      const { compId } = req.query;
      if (!compId) return res.status(400).send('compId required');
      const comp = await Competition.findById(compId).lean();
      if (!comp) return res.status(404).send('Competition not found');
      // Render a page that shows the comp and allows the logged-in user (or visitor) to accept
      return res.render('leadership_accept', { comp, user: req.user });
    } catch (err) {
      console.error('GET /leadership/accept error', err);
      res.status(500).send('Error loading accept page');
    }
  });

  // 3) Competition view page — displays status, participants, shareable invite link, and submission UI
  app.get('/leadership/comp/:id', async (req, res) => {
    try {
      const comp = await Competition.findById(req.params.id).lean();
      if (!comp) return res.status(404).send('Competition not found');
      // Fetch submissions for display (optional)
      const subs = await Submission.find({ competition: comp._id }).sort({ submittedAt: 1 }).lean();
      return res.render('leadership_competition', {
    comp,
    submissions: subs,
    user: req.user,
    baseUrl: req.protocol + "://" + req.get("host")
  });
    } catch (err) {
      console.error('GET /leadership/comp/:id error', err);
      res.status(500).send('Error loading competition page');
    }
  });

  // 4) Weekly-only leaderboard: compute winners from competitions that finished in last 7 days
  // Replace your existing /leadership/leaderboard route with this
  app.get('/leadership/leaderboard', async (req, res) => {
    try {
      const since = new Date();
      since.setDate(since.getDate() - 7); // last 7 days (weekly)

      // find competitions that finished in the last 7 days (status finished and endsAt >= since)
      const finishedComps = await Competition.find({
        status: 'finished',
        endsAt: { $exists: true, $gte: since }
      }).lean();

      // Map to accumulate wins and score for winners
      const tally = {}; // email -> { email, name, wins, score }

      for (const comp of finishedComps) {
        const subs = await Submission.find({ competition: comp._id }).sort({ score: -1, submittedAt: 1 }).limit(1).lean();
        if (!subs || subs.length === 0) continue;
        const winner = subs[0];
        const email = (winner.participantEmail || '').toLowerCase();
        if (!email) continue;
        if (!tally[email]) tally[email] = { email, name: null, wins: 0, score: 0 };
        tally[email].wins += 1;
        tally[email].score += Math.round(Number(winner.score || 0));

        // try fill name from competition participants
        const part = (comp.participants || []).find(p => (p.email || '').toLowerCase() === email);
        if (part && part.name) tally[email].name = part.name;
      }

      const board = Object.values(tally).sort((a,b) => {
        if (b.wins !== a.wins) return b.wins - a.wins;
        return b.score - a.score;
      });

      res.json({ board });
    } catch (err) {
      console.error('Leaderboard fetch failed', err);
      res.status(500).json({ error: 'Failed to fetch leaderboard' });
    }
  });



  // Invite competitor: creates a competition and emails the invitee
  app.post('/leadership/invite', async (req, res) => {
  try {
    console.log("Current user:", req.user);
    const { email, name, topic, title, durationMinutes } = req.body;

    if (!email) {
      return res.status(400).json({ error: "Email required" });
    }

    const comp = new Competition({
      title: title || `Duel: ${topic || "Challenge"}`,
      inviter: req.user._id,
      participants: [
        {
          user: req.user._id,
          email: req.user.email,
          name: req.user.name,
          accepted: true
        },
        {
          email,
          name,
          accepted: false
        }
      ],
      settings: {
        topic,
        durationMinutes: durationMinutes || 30
      }
    });

    await comp.save();
  const baseUrl =
  process.env.BASE_URL || `${req.protocol}://${req.get("host")}`;

  const acceptLink =
  `${baseUrl}/leadership/accept?compId=${comp._id}`;

    await sendEmail(
      email,
      `${req.user.name} invited you to a Leadership duel`,
      `
      <h2>Astrava AI Challenge ⚔️</h2>

      <p>${req.user.name} invited you to compete.</p>

      <p><strong>Topic:</strong> ${topic || "General"}</p>
      <p><strong>Duration:</strong> ${durationMinutes || 30} minutes</p>

      <p>
        <a href="${acceptLink}"
        style="padding:12px 20px;background:#ff7b00;color:white;text-decoration:none;border-radius:6px;">
        Accept Challenge
        </a>
      </p>

      <p>If the button doesn't work:</p>
      <p>${acceptLink}</p>
      `
    );

    console.log("📧 Invite email sent to:", email);

    res.json({ competition: comp });

  } catch (err) {
    console.error(" Invite error:", err);
    res.status(500).json({ error: "Invite failed" });
  }
  });
  // Accept invite (clicked from email or via UI)
  app.post('/leadership/accept', async (req, res) => {
    try {
      const { compId, name, email } = req.body;
      if (!compId) return res.status(400).json({ error: 'compId required' });

      const comp = await Competition.findById(compId);
      if (!comp) return res.status(404).json({ error: 'Competition not found' });

      // find unaccepted participant and mark them accepted
      const part = comp.participants.find(p => !p.accepted);
      if (!part) return res.status(400).json({ error: 'No pending invite found' });

      part.accepted = true;
      if (req.user && !part.user) part.user = req.user._id;
      if (name) part.name = name;
      if (email) part.email = email;

      const bothAccepted = comp.participants.every(p => p.accepted);

      if (bothAccepted) {
        comp.status = 'active';
        comp.startAt = new Date();
        comp.endsAt = new Date(Date.now() + (comp.settings?.durationMinutes || 30) * 60 * 1000);

        // ── GENERATE QUESTIONS when competition goes active ──
        try {
          const questions = await generateCompetitionQuestions(
            comp.settings?.topic || 'General Knowledge', 7
          );
          comp.questions = questions;
          comp.questionsGenerated = true;
          console.log(`✅ Generated ${questions.length} questions for comp ${comp._id}`);
        } catch (qErr) {
          console.error('Question generation failed', qErr.message);
          // fallback: add 3 generic questions so competition can still proceed
          comp.questions = [
            { id: 'q1', question: `Explain a core concept of ${comp.settings?.topic || 'this topic'} in your own words.`, type: 'open', difficulty: 'easy', maxScore: 8 },
            { id: 'q2', question: `What are the most common real-world applications of ${comp.settings?.topic || 'this topic'}?`, type: 'open', difficulty: 'medium', maxScore: 10 },
            { id: 'q3', question: `Describe a challenging problem related to ${comp.settings?.topic || 'this topic'} and how you would solve it.`, type: 'open', difficulty: 'hard', maxScore: 15 }
          ];
          comp.questionsGenerated = true;
        }

        await comp.save();

        // Email both participants with competition link + start notice
        const baseUrl = process.env.BASE_URL || `${req.protocol}://${req.get('host')}`;
        const compLink = `${baseUrl}/leadership/comp/${comp._id}`;

        for (const p of comp.participants) {
          if (p.email) {
            try {
              await sendEmail(p.email,
                `⚔️ Competition Started: ${comp.title}`,
                `
                <div style="font-family:sans-serif;max-width:500px">
                  <h2 style="color:#ff7b00">⚔️ Your duel has begun!</h2>
                  <p><strong>Topic:</strong> ${comp.settings?.topic || 'General'}</p>
                  <p><strong>Time limit:</strong> ${comp.settings?.durationMinutes || 30} minutes</p>
                  <p><strong>${comp.questions?.length || 0} questions</strong> are waiting for you.</p>
                  <p>
                    <a href="${compLink}"
                      style="display:inline-block;padding:14px 24px;background:#ff7b00;color:#fff;text-decoration:none;border-radius:8px;font-weight:bold">
                      Open Competition →
                    </a>
                  </p>
                  <p style="color:#888;font-size:13px">Link: ${compLink}</p>
                </div>
                `
              );
            } catch (mailErr) {
              console.warn('Failed to email competition start to', p.email, mailErr?.message);
            }
          }
        }
      } else {
        await comp.save();
      }

      res.json({ competition: comp });
    } catch (err) {
      console.error('Accept error', err?.stack || err);
      res.status(500).json({ error: 'Accept failed' });
    }
  });

  // Submit answers with per-question AI evaluation
  app.post('/leadership/submit', upload.single('file'), async (req, res) => {
    try {
      const { compId, participantEmail, answers } = req.body;
      // answers = JSON string: [ { questionId, answerText }, ... ]

      if (!compId) return res.status(400).json({ error: 'compId required' });

      const comp = await Competition.findById(compId);
      if (!comp) return res.status(404).json({ error: 'Competition not found' });
      if (comp.status !== 'active') return res.status(400).json({ error: 'Competition not active' });

      const pEmail = (participantEmail || req.user?.email || '').toLowerCase();
      if (!pEmail) return res.status(400).json({ error: 'participantEmail required' });

      // Check if this participant already submitted
      const alreadySubmitted = comp.participantAnswers.find(
        pa => pa.email.toLowerCase() === pEmail
      );
      if (alreadySubmitted) {
        return res.status(400).json({ error: 'Already submitted' });
      }

      // Parse answers array
      let parsedAnswers = [];
      try {
        parsedAnswers = typeof answers === 'string' ? JSON.parse(answers) : (answers || []);
      } catch (e) {
        return res.status(400).json({ error: 'Invalid answers format' });
      }

      // ── EVALUATE each answer with AI ──
      const evaluatedAnswers = [];
      let totalScore = 0;
      const topic = comp.settings?.topic || 'General';

      for (const q of comp.questions) {
        const userAnswer = parsedAnswers.find(a => a.questionId === q.id);
        const answerText = userAnswer?.answerText?.trim() || '';

        if (!answerText) {
          evaluatedAnswers.push({
            questionId: q.id,
            answerText: '',
            score: 0,
            feedback: 'No answer provided.',
            submittedAt: new Date()
          });
          continue;
        }

        // AI evaluation per question
        let score = 0;
        let feedback = '';

        try {
          const evalPrompt = `You are an expert evaluator for the topic: "${topic}".

Question: ${q.question}
Max score: ${q.maxScore}

Student's answer:
"""
${answerText.slice(0, 1000)}
"""

Evaluate this answer strictly and objectively. Consider:
1. Technical correctness and depth
2. Clarity and structure of explanation
3. Use of examples or real-world connections
4. Completeness relative to the question

Return ONLY valid JSON:
{
  "score": <number between 0 and ${q.maxScore}>,
  "feedback": "<2-3 sentence specific feedback explaining the score, what was good and what was missing>"
}`;

          const evalResp = await axios.post(GROQ_API_URL, {
            model: 'llama-3.3-70b-versatile',
            messages: [
              { role: 'system', content: 'You are a strict, fair evaluator. Return valid JSON only.' },
              { role: 'user', content: evalPrompt }
            ],
            temperature: 0.1,
            max_tokens: 300
          }, { headers: { Authorization: `Bearer ${process.env.GROQ_API_KEY}`, 'Content-Type': 'application/json' } });

          const evalRaw = evalResp.data.choices[0].message.content.trim()
            .replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
          const evalData = JSON.parse(evalRaw);
          score = Math.max(0, Math.min(q.maxScore, Number(evalData.score) || 0));
          feedback = evalData.feedback || '';
        } catch (evalErr) {
          // fallback scoring: length heuristic
          score = answerText.length > 200
            ? Math.round(q.maxScore * 0.6)
            : answerText.length > 50
              ? Math.round(q.maxScore * 0.3)
              : 0;
          feedback = 'Evaluated based on answer completeness.';
          console.warn('AI eval failed for q', q.id, evalErr?.message);
        }

        totalScore += score;
        evaluatedAnswers.push({
          questionId: q.id,
          answerText,
          score,
          feedback,
          submittedAt: new Date()
        });
      }

      // Save this participant's answers
      comp.participantAnswers.push({
        email: pEmail,
        userId: req.user?._id || null,
        answers: evaluatedAnswers,
        totalScore,
        submittedAt: new Date()
      });

      // ── CHECK IF BOTH SUBMITTED → determine winner ──
      const totalParticipants = comp.participants.length;
      const totalSubmitted = comp.participantAnswers.length;
      const timeExpired = new Date() > comp.endsAt;

      if (totalSubmitted >= totalParticipants || timeExpired) {
        comp.status = 'finished';

        // Sort by totalScore desc, then by submission time asc (faster = better on tie)
        const sorted = [...comp.participantAnswers].sort((a, b) => {
          if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
          return new Date(a.submittedAt) - new Date(b.submittedAt);
        });

        // Assign ranks
        sorted.forEach((pa, i) => {
          const found = comp.participantAnswers.find(p => p.email === pa.email);
          if (found) found.rank = i + 1;
        });

        const winnerEntry = sorted[0];
        const runnerUp = sorted[1];
        const margin = runnerUp ? (winnerEntry.totalScore - runnerUp.totalScore) : winnerEntry.totalScore;

        // Find winner's name from participants
        const winnerParticipant = comp.participants.find(
          p => (p.email || '').toLowerCase() === winnerEntry.email.toLowerCase()
        );

        comp.winner = {
          email: winnerEntry.email,
          name: winnerParticipant?.name || winnerEntry.email,
          totalScore: winnerEntry.totalScore,
          margin
        };

        // Update global leaderboard
        await LeaderEntry.findOneAndUpdate(
          { email: winnerEntry.email },
          {
            $inc: { wins: 1, score: Math.round(winnerEntry.totalScore) },
            $set: { lastSeen: new Date(), name: winnerParticipant?.name || winnerEntry.email }
          },
          { upsert: true }
        );

        // Email results to everyone
        const baseUrl = process.env.BASE_URL || `${req.protocol}://${req.get('host')}`;
        const resultsLink = `${baseUrl}/leadership/comp/${comp._id}`;

        const maxPossible = comp.questions.reduce((s, q) => s + (q.maxScore || 10), 0);

        for (const p of comp.participants) {
          if (!p.email) continue;
          const pa = comp.participantAnswers.find(pa => pa.email.toLowerCase() === p.email.toLowerCase());
          const isWinner = p.email.toLowerCase() === winnerEntry.email.toLowerCase();

          try {
            await sendEmail(p.email,
              `${isWinner ? '🏆 You WON!' : '📊 Results:'} ${comp.title}`,
              `
              <div style="font-family:sans-serif;max-width:500px">
                <h2>${isWinner ? '🏆 Congratulations — You Won!' : '📊 Competition Results'}</h2>
                <p><strong>Topic:</strong> ${comp.settings?.topic || 'General'}</p>
                <hr/>
                <h3>Final Scores</h3>
                ${sorted.map((s, i) => `
                  <div style="padding:8px;background:${i===0?'#fff8ee':'#f9f9f9'};border-radius:6px;margin-bottom:6px;">
                    <strong>${i+1}. ${s.email}</strong> — ${s.totalScore}/${maxPossible} points
                    ${i===0 ? ' 🏆' : ''}
                  </div>
                `).join('')}
                <p><strong>Winner:</strong> ${comp.winner.name} (by ${margin} points)</p>
                <a href="${resultsLink}" style="display:inline-block;padding:12px 20px;background:#ff7b00;color:#fff;text-decoration:none;border-radius:8px;margin-top:10px">
                  View Detailed Results →
                </a>
              </div>
              `
            );
          } catch (mailErr) {
            console.warn('Result email failed for', p.email, mailErr?.message);
          }
        }
      }

      await comp.save();

      res.json({
        ok: true,
        totalScore,
        maxPossible: comp.questions.reduce((s, q) => s + (q.maxScore || 10), 0),
        answers: evaluatedAnswers,
        competitionFinished: comp.status === 'finished',
        winner: comp.winner || null
      });

    } catch (err) {
      console.error('Submit error', err?.stack || err);
      res.status(500).json({ error: 'Submit failed' });
    }
  });



  // Temporary test route — remove in production
  app.get('/test-email', async (req, res) => {
    try {
      await sendEmail(process.env.FROM_EMAIL, 'Astrava test email', '<p>This is a test email from your Astrava app.</p>');
      res.send('Test email sent (check inbox).');
    } catch (err) {
      res.status(500).send('Failed to send test email: ' + (err && err.message ? err.message : err));
    }
  });

  // Recent competitions for the leadership page (last 20)
  app.get('/competitions/recent', async (req, res) => {
    try {
      const comps = await Competition.find().sort({ createdAt: -1 }).limit(20).lean();
      res.json({ competitions: comps });
    } catch (err) {
      console.error('Failed to fetch recent comps', err);
      res.status(500).json({ error: 'Failed to fetch' });
    }
  });


  // ----- Consistency endpoints -----
  // GET month status
  // Query params: year (YYYY), month (0-11). If missing, current month is used.
  app.get('/consistency/month', async (req, res) => {
    try {
      const year = parseInt(req.query.year, 10);
      const month = parseInt(req.query.month, 10);
      const now = new Date();
      const y = Number.isInteger(year) ? year : now.getFullYear();
      const m = Number.isInteger(month) ? month : now.getMonth();

      const start = new Date(y, m, 1, 0, 0, 0, 0);
      const end = new Date(y, m + 1, 1, 0, 0, 0, 0);

  const q = { user: req.user._id, date: { $gte: start, $lt: end } };
  if (req.query.pathId) q.learningPath = req.query.pathId;
  const entries = await Consistency.find(q).lean();

      const map = {};
      entries.forEach(e => {
        const d = new Date(e.date);
        map[d.getDate()] = {
          status: e.status,
          proofUrl: e.proofUrl || null,
          notes: e.notes || '',
          learningPath: e.learningPath ? String(e.learningPath) : null
        };
      });

      res.json({ ok: true, year: y, month: m, entries: map });
    } catch (err) {
      console.error('GET /consistency/month error', err);
      res.status(500).json({ ok: false, error: 'server error' });
    }
  });

  // POST mark a date complete / partial. Accepts JSON:
  // { date: "2026-03-05", status: "completed"|"partial"|"missed"|"proof", learningPath: "<id>", proofUrl?: "<url>", notes?: "" }
  app.post('/consistency/mark', async (req, res) => {
    try {
      const { date, status = 'completed', learningPath = null, proofUrl = null, notes = '' } = req.body;
      if (!date) return res.status(400).json({ ok: false, error: 'date required' });

      // Normalize date to midnight local timezone for storage (so same key)
      const d = new Date(date);
      d.setHours(0,0,0,0);

      const upsert = {
        user: req.user._id,
        learningPath,
        date: d,
        status,
        proofUrl,
        notes,
        createdAt: new Date()
      };

      const doc = await Consistency.findOneAndUpdate(
        { user: req.user._id, date: d },
        upsert,
        { upsert: true, new: true, setDefaultsOnInsert: true }
      );

      res.json({ ok: true, entry: doc });
    } catch (err) {
      console.error('POST /consistency/mark error', err);
      res.status(500).json({ ok: false, error: 'server error' });
    }
  });






  const multerProof = multer({ dest: path.join(__dirname, 'uploads/proofs') });

  // --- Local template library (simple; extend as you want) ---
  const PATH_TEMPLATES = {
    "english-speaking": (days, minutes) => {
      const tasks = [];
      for (let d = 1; d <= days; d++) {
        const base = {
          dayNumber: d,
          title: `English Practice — Day ${d}`,
          durationMins: Math.min(minutes, 20),
          description: '',
          passCriteria: 'Mark core practice complete; optionally upload 1-min audio',
          resources: [],
          xp: 10
        };
        if (d % 4 === 0) {
          base.description = 'Spaced repetition — repeat earlier micro-skill + short quiz';
          base.resources.push({ title: 'Pronunciation quick drill', url: 'https://www.youtube.com/watch?v=xyz', type: 'video' });
        } else if (d % 3 === 0) {
          base.description = 'Conversation practice with prompts (roleplay)';
          base.resources.push({ title: '5 speaking prompts', url: 'https://example.com/prompts', type: 'article' });
        } else {
          base.description = 'Warmup + core practice + reflection';
          base.resources.push({ title: 'Shadowing clip (2m)', url: 'https://example.com/shadow.mp3', type: 'audio' });
        }
        tasks.push(base);
      }
      return tasks;
    },

    "fitness-quick-10": (days, minutes) => {
      const tasks = [];
      for (let d = 1; d <= days; d++) {
        const base = {
          dayNumber: d,
          title: `Workout Day ${d}`,
          durationMins: Math.min(minutes, 30),
          description: 'Mobility + core practice + short nutrition note',
          passCriteria: 'Complete core workout and upload optional food photo',
          resources: [{ title: '20-min HIIT', url: 'https://example.com/hiit', type: 'video' }],
          xp: 15
        };
        if (d % 7 === 0) base.description += ' — Weekly review & weigh-in';
        tasks.push(base);
      }
      return tasks;
    }
  };

  const { nanoid } = require('nanoid'); // add at top of app.js near other requires
  // npm i nanoid if not present

  // helper: normalize resources (accept objects, JSON strings, or simple strings)
  function normalizeResources(resources) {
    if (!resources) return [];
    if (!Array.isArray(resources)) resources = [resources];

    return resources.map(r => {
      // already object with fields
      if (r && typeof r === 'object' && (r.title || r.url || r.type)) {
        return { title: String(r.title || ''), url: String(r.url || ''), type: String(r.type || '') };
      }
      // string that might be JSON
      if (typeof r === 'string') {
        const s = r.trim();
        try {
          const parsed = JSON.parse(s);
          if (Array.isArray(parsed)) {
            // return first object-like entry
            const first = parsed[0] || {};
            return { title: String(first.title || ''), url: String(first.url || ''), type: String(first.type || '') };
          } else if (parsed && typeof parsed === 'object') {
            return { title: String(parsed.title || ''), url: String(parsed.url || ''), type: String(parsed.type || '') };
          }
        } catch (e) {
          // not JSON — try to parse simple "title: 'X', url: 'Y'" patterns:
          const mUrl = s.match(/https?:\/\/\S+/);
          return {
            title: (mUrl ? s.replace(mUrl[0],'').trim().replace(/['"]/g,'') : s).slice(0,80),
            url: mUrl ? mUrl[0] : '',
            type: ''
          };
        }
      }
      // fallback empty resource
      return { title: '', url: '', type: '' };
    });
  }

  // create generator: create daily micro-tasks filling hoursPerDay (hours)
  app.post('/learning-path/generate', async (req, res) => {
    try {
      const { topic, level = 'Beginner', hoursPerDay = 0.5, days = 30, batchName } = req.body;
      const daysN = Math.min(Math.max(Number(days) || 30, 3), 365);
      const hours = Math.max(Number(hoursPerDay) || 0.5, 0.1);
      const minutesPerDay = Math.round(hours * 60);

      // micro-task templates — keep it simple and instructional
      function buildDay(dayNum) {
        // split minutes into 3 tasks (warmup, core, challenge/reflection)
        const warmup = Math.max(5, Math.round(minutesPerDay * 0.25));
        const core = Math.max(10, Math.round(minutesPerDay * 0.5));
        const challenge = Math.max(5, minutesPerDay - warmup - core);

        const todos = [
          {
            todoId: nanoid(8),
            title: `Warm-up: quick concept recap (Day ${dayNum})`,
            durationMins: warmup,
            description: 'Review last lesson / 2-minute read or flashcards',
            resources: normalizeResources([{ title: 'Quick recap', url: '', type: 'article' }])
          },
          {
            todoId: nanoid(8),
            title: `Core practice: main exercise (Day ${dayNum})`,
            durationMins: core,
            description: 'Do the main practice set or tutorial for today.',
            resources: normalizeResources([{ title: 'Guided exercise', url: '', type: 'video' }])
          },
          {
            todoId: nanoid(8),
            title: `Challenge: small active task or quiz (Day ${dayNum})`,
            durationMins: challenge,
            description: 'Try the mini-challenge or short quiz, then reflect 1–2 lines.',
            resources: normalizeResources([{ title: 'Mini challenge', url: '', type: 'exercise' }])
          }
        ];

        // occasional extra resource or review
        if (dayNum % 7 === 0) {
          todos.push({
            todoId: nanoid(8),
            title: `Weekly review & mini project (Day ${dayNum})`,
            durationMins: Math.max(10, Math.round(minutesPerDay * 0.4)),
            description: 'Summarize week, push a small artifact or short quiz.',
            resources: normalizeResources([{ title: 'Weekly checklist', url: '', type: 'article' }])
          });
        }
        return { dayNumber: dayNum, todos };
      }

      const tasks = [];
      for (let d = 1; d <= daysN; d++) tasks.push(buildDay(d));

      const batchId = batchName ? `batch_${nanoid(6)}` : null;
      const batchObj = batchId ? { batchId, name: batchName, startDate: new Date(), participants: [req.user._id] } : null;

      const lp = new LearningPath({
        user: req.user._id,
        topic: (topic || 'General').slice(0,80),
        level,
        hoursPerDay: Number(hours),
        days: daysN,
        roadmap: `Auto-generated ${daysN}d plan for ${topic || 'General'} — ${hours}h/day`,
        tasks,
        batches: batchObj ? [batchObj] : []
      });

      await lp.save();

      res.json({ ok: true, path: lp });
    } catch (err) {
      console.error('POST /learning-path/generate error', err);
      res.status(500).json({ ok: false, error: 'server error' });
    }
  });

  // log a todo as completed or undone
  // body: { dayNumber: 1, todoId: 'abc', action: 'complete'|'undo', proofUrl?: '' }
  app.post('/learning-path/:id/log', async (req, res) => {
    try {
      const { dayNumber, todoId, action = 'complete', proofUrl = null } = req.body;
      if (!dayNumber || !todoId) return res.status(400).json({ ok: false, error: 'dayNumber and todoId required' });

      const lp = await LearningPath.findById(req.params.id);
      if (!lp) return res.status(404).json({ ok: false, error: 'path not found' });

      // find the day & todo
      const day = lp.tasks.find(t => Number(t.dayNumber) === Number(dayNumber));
      if (!day) return res.status(404).json({ ok: false, error: 'day not found in path' });

      const todo = day.todos.find(td => td.todoId === todoId);
      if (!todo) return res.status(404).json({ ok: false, error: 'todo not found' });

      if (action === 'complete') {
        todo.done = true;
        if (proofUrl) todo.proofUrl = proofUrl;

        // record completion in completedTodos if not present
        const already = lp.completedTodos.find(c => c.dayNumber === Number(dayNumber) && c.todoId === todoId);
        if (!already) {
          lp.completedTodos.push({ dayNumber: Number(dayNumber), todoId, completedAt: new Date(), proofUrl: proofUrl || null });
        }
      } else if (action === 'undo') {
        todo.done = false;
        todo.proofUrl = null;
        lp.completedTodos = lp.completedTodos.filter(c => !(c.dayNumber === Number(dayNumber) && c.todoId === todoId));
      } else {
        return res.status(400).json({ ok: false, error: 'unknown action' });
      }

      // award simple badges based on completedTodos count
      const completedCount = lp.completedTodos.length;
      const existingBadgeKeys = new Set(lp.badges.map(b => b.key));

      const badgeThresholds = [
        { k: '3-day', t: 3, title: '3-day streak' },
        { k: '7-day', t: 7, title: '7-day streak' },
        { k: '30-day', t: 30, title: '30-day warrior' }
      ];
      badgeThresholds.forEach(b => {
        if (completedCount >= b.t && !existingBadgeKeys.has(b.k)) {
          lp.badges.push({ key: b.k, title: b.title, awardedAt: new Date() });
        }
      });

      await lp.save();

      // Update Consistency collection too (mark date)
      // create a date for the day within the path (we use path creation month as anchor)
      const anchor = lp.createdAt || new Date();
      const dateForDay = new Date(anchor.getFullYear(), anchor.getMonth(), Number(dayNumber));
      dateForDay.setHours(0,0,0,0);

      await Consistency.findOneAndUpdate(
        { user: req.user._id, learningPath: lp._id, date: dateForDay },
        { user: req.user._id, learningPath: lp._id, date: dateForDay, status: 'completed', proofUrl: proofUrl || null, notes: `todo:${todoId}`, createdAt: new Date() },
        { upsert: true, new: true }
      );

      res.json({ ok: true, path: lp, completedCount });
    } catch (err) {
      console.error('POST /learning-path/:id/log error', err);
      res.status(500).json({ ok: false, error: 'server error' });
    }
  });

  // POST /consistency/proof  -> simple file upload returning proofUrl (local storage)
  app.post('/consistency/proof', multerProof.single('file'), async (req, res) => {
    try {
      if (!req.file) return res.status(400).json({ ok: false, error: 'file required' });
      // you may want to move/rename file or upload to S3. For now return local path URL
      const publicPath = `/uploads/proofs/${req.file.filename}`;
      res.json({ ok: true, proofUrl: publicPath });
    } catch (err) {
      console.error('POST /consistency/proof', err);
      res.status(500).json({ ok: false, error: 'upload failed' });
    }
  });

  // GET /consistency/stats?pathId=<id>
  // returns currentStreak and bestStreak for that path for this user
  app.get('/consistency/stats', async (req, res) => {
    try {
      const { pathId } = req.query;
      const query = { user: req.user._id };
      if (pathId) query.learningPath = pathId;

      const entries = await Consistency.find(query).sort({ date: 1 }).lean();

      // compute current streak (most recent consecutive days ending today)
      let best = 0;
      let cur = 0;
      const byDate = {};
      entries.forEach(e => { byDate[(new Date(e.date)).toDateString()] = e; });

      const today = new Date();
      // scanning backwards from today
      let cursor = new Date(today);
      let running = 0;
      while (true) {
        const key = cursor.toDateString();
        const e = byDate[key];
        if (e && (e.status === 'completed' || e.status === 'proof')) {
          running++;
        } else {
          break;
        }
        cursor.setDate(cursor.getDate() - 1);
      }
      cur = running;

      // compute best streak by scanning
      let currentRun = 0;
      let lastDate = null;
      entries.forEach(e => {
        const d = new Date(e.date);
        if (!lastDate) {
          currentRun = (e.status === 'completed' || e.status === 'proof') ? 1 : 0;
        } else {
          const diffDays = Math.round((d - lastDate) / (1000*60*60*24));
          if (diffDays === 1 && (e.status === 'completed' || e.status === 'proof')) currentRun++;
          else currentRun = (e.status === 'completed' || e.status === 'proof') ? 1 : 0;
        }
        lastDate = d;
        if (currentRun > best) best = currentRun;
      });

      // also return totalDays and totalSessions for Progress panel
      const totalDays = entries.filter(e =>
        e.status === 'completed' || e.status === 'proof'
      ).length;

      const totalSessions = await FocusSession.countDocuments({
        user: req.user._id,
        end: { $exists: true }
      });

      res.json({ ok: true, currentStreak: cur, bestStreak: best, totalDays, totalSessions });
    } catch (err) {
      console.error('GET /consistency/stats error', err);
      res.status(500).json({ ok: false, error: 'server error' });
    }
  });

// POST /sessions/generate-title  ── generate smart 4-6 word title from first message
app.post('/sessions/generate-title', async (req, res) => {
  try {
    const { message } = req.body;
    if (!message || !message.trim()) return res.json({ title: 'New Conversation' });

    const resp = await axios.post(GROQ_API_URL, {
      model: 'llama-3.1-8b-instant',
      messages: [
        {
          role: 'system',
          content: 'Generate a concise 3-5 word title summarizing what the user wants to learn or asked about. Return ONLY the title words — no quotes, no punctuation, no explanation.'
        },
        { role: 'user', content: message.slice(0, 300) }
      ],
      temperature: 0.3,
      max_tokens: 15
    }, {
      headers: {
        Authorization: `Bearer ${process.env.GROQ_API_KEY}`,
        'Content-Type': 'application/json'
      }
    });

    const raw = resp.data.choices?.[0]?.message?.content || '';
    // strip any quotes or trailing punctuation the model might add
    const title = raw.trim().replace(/^["']|["']$/g, '').replace(/[.!?]+$/, '').slice(0, 60) || message.slice(0, 50);
    res.json({ title });
  } catch (err) {
    console.error('Title generation error:', err.message);
    // fallback: use the first 50 chars of the user message
    res.json({ title: (req.body.message || 'New Conversation').slice(0, 50) });
  }
});

// ══════════════════════════════════════════════════
//  SENTINEL AI — Emotion-Adaptive Content Engine
// ══════════════════════════════════════════════════
app.post('/sentinel/adapt', async (req, res) => {
  try {
    const { emotion, topic, currentContent, lastMessages } = req.body;

    const adaptationMap = {
      confused: `The student looks CONFUSED. Completely rewrite this explanation:
- Use a super simple real-world analogy (Netflix, Instagram, WhatsApp, etc.)
- Break into maximum 3 bullet points
- Add one tiny worked example
- End with exactly: "Does this make more sense now? 💡"`,

      sad: `The student looks SAD or disengaged. Rewrite with:
- Warm, encouraging tone
- Open with: "You're doing great — let's take this one step at a time 🌟"  
- Break into tiny micro-steps (5 lines max each)
- Add a small motivational phrase at the end`,

      angry: `The student looks FRUSTRATED. Completely switch the approach:
- Open with a shocking real-world hook: "Did you know [topic] powers [famous app]?"
- Make it feel exciting and immediately relevant
- 3-4 sentences max — short and punchy
- End with a question that makes them want to keep reading`,

      disgusted: `The student looks BORED. Make this dramatically more interesting:
- Start with a mind-blowing paradox or fact about this topic
- Format as a challenge: "Can YOU figure out why this works in 30 seconds? ⚡"
- Connect to something they care about (money, gaming, social media, AI)
- Make the first sentence impossible to ignore`,

      fearful: `The student looks ANXIOUS or overwhelmed. Simplify drastically:
- Reduce to ONE core concept only — strip everything else away
- Use the simplest language possible (Grade 5 level)
- Add this line: "Take a breath. This is simpler than it looks 🧘"
- End with one single tiny action they can do RIGHT NOW`,

      surprised: `The student looks genuinely curious and engaged! Capitalize on this momentum:
- Dive into the most fascinating advanced aspect of this topic
- Add a "pro tip" or insider insight they wouldn't find in textbooks
- Say: "Here's where it gets really interesting..."
- Push complexity up slightly — they're ready`,

      happy: `The student is in FLOW STATE — deep focus. Maintain and push:
- Keep the current depth and complexity
- Add a slight forward-looking challenge  
- Connect seamlessly to what comes next in the topic
- Don't break the flow — stay smooth and continuous`,

      neutral: `The student looks neutral/zoning out. Re-engage immediately:
- Open with a provocative question they cannot ignore
- Add a surprising real-world connection nobody expects
- Make the first sentence a cliffhanger
- Keep total length under 100 words`
    };

    const instruction = adaptationMap[emotion] || adaptationMap.neutral;
    const recentContext = Array.isArray(lastMessages) && lastMessages.length
      ? `\nRecent conversation context:\n${lastMessages.slice(-3).map(m => `${m.role}: ${m.content}`).join('\n')}`
      : '';

    const prompt = `You are SENTINEL — the world's first emotion-adaptive AI tutor.

Student's detected emotional state: **${emotion}**
Current topic: "${topic || 'current lesson'}"
${recentContext}

Content to adapt:
"""
${currentContent || 'No specific content — provide a re-engagement hook for the topic.'}
"""

Instruction: ${instruction}

Rules:
- Return ONLY the adapted content in clean Markdown
- NO meta-commentary like "Here is the adapted version"  
- NO preamble — start directly with the content
- Be concise: max 200 words unless the instruction says otherwise`;

    const response = await axios.post(GROQ_API_URL, {
      model: 'llama-3.1-8b-instant',
      messages: [
        { role: 'system', content: 'You are SENTINEL, an emotion-adaptive AI tutor. Rewrite content based on the student\'s real-time emotional state. Be direct, impactful, and empathetic.' },
        { role: 'user', content: prompt }
      ],
      temperature: 0.45,
      max_tokens: 600
    }, {
      headers: {
        Authorization: `Bearer ${process.env.GROQ_API_KEY}`,
        'Content-Type': 'application/json'
      }
    });

    const adapted = response.data.choices[0].message.content || '';
    res.json({ ok: true, adapted, emotion });

  } catch (err) {
    console.error('SENTINEL /sentinel/adapt error:', err.response?.data || err.message);
    res.status(500).json({ ok: false, error: 'Adaptation failed' });
  }
});

// SENTINEL session log — stores emotion history per session
app.post('/sentinel/log', async (req, res) => {
  try {
    // lightweight in-memory log (attach to session if needed)
    const { sessionId, emotion, timestamp } = req.body;
    // For now just acknowledge — you can extend to store in MongoDB Session model
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ ok: false });
  }
});

  // Fetch full competition results
  app.get('/leadership/results/:compId', async (req, res) => {
    try {
      const comp = await Competition.findById(req.params.compId).lean();
      if (!comp) return res.status(404).json({ ok: false, error: 'Not found' });

      const maxPossible = (comp.questions || []).reduce((s, q) => s + (q.maxScore || 10), 0);

      res.json({
        ok: true,
        comp: {
          _id: comp._id,
          title: comp.title,
          topic: comp.settings?.topic,
          status: comp.status,
          questions: comp.questions || [],
          participantAnswers: comp.participantAnswers || [],
          winner: comp.winner || null,
          maxPossible,
          participants: comp.participants || [],
          endsAt: comp.endsAt
        }
      });
    } catch (err) {
      console.error('Results fetch error', err);
      res.status(500).json({ ok: false, error: 'Server error' });
    }
  });

  app.get("/home", (req, res) => res.render("home.ejs"));
  app.get("/", (req, res) => {
    res.redirect("/home");
  });