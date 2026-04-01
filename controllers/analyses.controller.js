import { sql } from "../config/db.js";
import { geminiModel } from "../config/gemini.config.js";
import getUserFromClerk from "../lib/getUserFromClerk.js";

// ── build the prompt ──────────────────────────────────────────────────────────
const buildPrompt = (resumeText, jobDescription) => `
You are an expert ATS (Applicant Tracking System) and career coach AI.

Analyze the resume below against the job description and return a JSON object only.
No explanation, no markdown, no code blocks — just raw JSON.

RESUME:
${resumeText}

JOB DESCRIPTION:
${jobDescription}

Return this exact JSON structure:
{
  "match_score": <number 0-100>,
  "role_suitability": "<2-3 sentence paragraph about overall fit>",
  "strengths": ["<strength 1>", "<strength 2>", ...],
  "missing_skills": ["<skill 1>", "<skill 2>", ...],
  "keyword_optimization": ["<keyword 1>", "<keyword 2>", ...],
  "suggestions": ["<suggestion 1>", "<suggestion 2>", ...],
  "red_flags": ["<red flag 1>", "<red flag 2>", ...]
}

Rules:
- match_score must be a number between 0 and 100
- strengths: what the resume already has that matches the job
- missing_skills: important skills in the job description absent from the resume
- keyword_optimization: exact ATS keywords from the job description to naturally add to the resume
- suggestions: specific actionable improvements, be direct and concrete
- red_flags: anything that could hurt the application (gaps, vague descriptions, missing sections) — return empty array if none
- all arrays should have 3-6 items each
- return ONLY the JSON object, nothing else
`;

// ── POST /api/analyze ─────────────────────────────────────────────────────────
export const analyzeResume = async (req, res) => {
    try {
        const { user_id } = await getUserFromClerk(req);
        const { resume_id, job_description } = req.body;

        // validate inputs
        if (!resume_id || !job_description) {
            return res.status(400).json({ message: "resume_id and job_description are required" });
        }

        if (job_description.trim().length < 30) {
            return res.status(400).json({ message: "Job description is too short" });
        }

        // get resume + extracted text
        const [resume] = await sql`
            SELECT id, title, extracted_text FROM resumes
            WHERE id = ${resume_id} AND user_id = ${user_id}
        `;
        if (!resume) return res.status(404).json({ message: "Resume not found" });

        if (!resume.extracted_text || resume.extracted_text.trim().length === 0) {
            return res.status(400).json({ message: "Resume has no extracted text" });
        }

        console.log("🤖 Sending to Gemini...");

        // call gemini
        const prompt = buildPrompt(resume.extracted_text, job_description);
        const result = await geminiModel.generateContent(prompt);
        const rawText = result.response.text();

        console.log("📥 Gemini raw response:", rawText);

        // parse JSON — strip any accidental markdown fences
        const cleaned = rawText.replace(/```json|```/g, "").trim();
        let analysis;
        try {
            analysis = JSON.parse(cleaned);
        } catch (parseError) {
            console.error("❌ JSON parse failed:", parseError.message);
            return res.status(500).json({ message: "AI returned invalid response, please try again" });
        }

        // validate required fields came back
        const required = ["match_score", "role_suitability", "strengths", "missing_skills", "keyword_optimization", "suggestions", "red_flags"];
        for (const field of required) {
            if (analysis[field] === undefined) {
                return res.status(500).json({ message: `AI response missing field: ${field}` });
            }
        }

        console.log("✅ Analysis parsed, score:", analysis.match_score);

        // save analysis to DB
        const [saved] = await sql`
            INSERT INTO analyses (
                resume_id,
                user_id,
                job_description,
                match_score,
                role_suitability,
                strengths,
                missing_skills,
                keyword_optimization,
                suggestions,
                red_flags
            )
            VALUES (
                ${resume.id},
                ${user_id},
                ${job_description},
                ${analysis.match_score},
                ${analysis.role_suitability},
                ${JSON.stringify(analysis.strengths)},
                ${JSON.stringify(analysis.missing_skills)},
                ${JSON.stringify(analysis.keyword_optimization)},
                ${JSON.stringify(analysis.suggestions)},
                ${JSON.stringify(analysis.red_flags)}
            )
            RETURNING id, match_score, analysed_at
        `;

        // update last_analyzed_at on the resume
        await sql`
            UPDATE resumes SET last_analyzed_at = NOW() WHERE id = ${resume.id}
        `;

        console.log("💾 Analysis saved, id:", saved.id);

        return res.status(201).json({
            message: "Analysis complete",
            analysis: {
                id: saved.id,
                resume_id: resume.id,
                resume_title: resume.title,
                match_score: analysis.match_score,
                role_suitability: analysis.role_suitability,
                strengths: analysis.strengths,
                missing_skills: analysis.missing_skills,
                keyword_optimization: analysis.keyword_optimization,
                suggestions: analysis.suggestions,
                red_flags: analysis.red_flags,
                analysed_at: saved.analysed_at,
            },
        });
    } catch (error) {
        console.error("Analyze error:", {
            message: error.message,
            stack: error.stack,
        });
        return res.status(500).json({ message: error.message || "Analysis failed" });
    }
};

// ── GET /api/analyze/:resume_id ───────────────────────────────────────────────
// get all analyses for a specific resume
export const getAnalysesByResume = async (req, res) => {
    try {
        const [user]  = await getUserFromClerk(req);

        const analyses = await sql`
            SELECT id, resume_id, match_score, role_suitability,
                   strengths, missing_skills, keyword_optimization,
                   suggestions, red_flags, analysed_at
            FROM analyses
            WHERE resume_id = ${req.params.resume_id} AND user_id = ${user.id}
            ORDER BY analysed_at DESC
        `;

        return res.status(200).json({ analyses });
    } catch (error) {
        console.error("Get analyses error:", error);
        return res.status(500).json({ message: "Could not fetch analyses" });
    }
};

// ── GET /api/analyze/latest/:resume_id ───────────────────────────────────────
// get the most recent analysis for a resume
export const getLatestAnalysis = async (req, res) => {
    try {
        const { user_id } = await getUserFromClerk(req);
         

        const [analysis] = await sql`
            SELECT * FROM analyses
            WHERE resume_id = ${req.params.resume_id} AND user_id = ${user_id}
            ORDER BY analysed_at DESC
            LIMIT 1
        `;

        if (!analysis) return res.status(404).json({ message: "No analysis found for this resume" });

        return res.status(200).json({ analysis });
    } catch (error) {
        console.error("Get latest analysis error:", error);
        return res.status(500).json({ message: "Could not fetch analysis" });
    }
};

export const getUserAnalysis = async (req, res) => {
    try {
        const { user_id } = await getUserFromClerk(req);
        
        if (!user_id) {
            return res.status(404).json({ success: false, message: "User not found" });
        }

        const all_Analysis = await sql`
            SELECT 
                a.*, 
                r.title AS resume_title, 
                r.file_url AS resume_url,
                r.mimetype AS resume_type
            FROM analyses a
            INNER JOIN resumes r ON a.resume_id = r.id
            WHERE a.user_id = ${user_id}
            ORDER BY a.analysed_at DESC
        `;

        res.status(200).json({ success: true, data: all_Analysis });

    } catch (error) {
        console.log("Error in getUserAnalysis function", error);
        res.status(500).json({ success: false, message: "Internal Server Error" });
    }
}