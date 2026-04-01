import { sql } from "../config/db.js";
import { uploadBufferToCloudinary } from "../config/cloudinary.config.js";
import cloudinary from "../config/cloudinary.config.js";
import mammoth from "mammoth";
import getUserFromClerk from "../lib/getUserFromClerk.js";
import { createRequire } from "module";
const require = createRequire(import.meta.url);
const pdfParse = require("pdf-parse");

// ── helper: extract plain text from buffer ───────────────────────────────────
const extractText = async (buffer, mimetype) => {
    if (mimetype === "application/pdf") {
        const data = await pdfParse(buffer);
        return data.text;
    }
    if (
        mimetype ===
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    ) {
        const { value } = await mammoth.extractRawText({ buffer });
        return value;
    }
    throw new Error("Unsupported file type");
};

export const uploadResumeController = async (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({ message: "No file uploaded" });
        }

        const { user_id } = await getUserFromClerk(req);
        const { originalname, mimetype, buffer } = req.file;

        console.log("📁 File received:", { originalname, mimetype, size: buffer.length });

        // 1. extract text from buffer
        console.log("⏳ Starting text extraction...");

        const extractedText = await extractText(buffer, mimetype);
        console.log("📄 Text extracted, length:", extractedText.length);

        // 2. upload buffer directly to cloudinary (bypasses multer-storage-cloudinary)
        console.log("⏳ Starting Cloudinary upload...");

        const cloudinaryResult = await uploadBufferToCloudinary(buffer, originalname);
        console.log("☁️ Cloudinary upload done:", cloudinaryResult.secure_url);

        // 3. insert into DB
        const [resume] = await sql`
            INSERT INTO resumes (user_id, title, file_url, cloudinary_id, extracted_text, mimetype)
            VALUES ( ${user_id}, ${originalname}, ${cloudinaryResult.secure_url}, ${cloudinaryResult.public_id}, ${extractedText}, ${mimetype} )
            RETURNING id, title, file_url, created_at
        `;

        console.log("✅ Resume inserted:", resume);

        return res.status(201).json({ message: "Resume uploaded successfully", resume,});
    } catch (error) {
        console.error("Upload error:", {
            message: error.message,
            stack: error.stack,
        });
        return res.status(500).json({ message: error.message || "Upload failed" });
    }
};

// ── GET /api/resumes ──────────────────────────────────────────────────────────
export const getUserResumes = async (req, res) => {
    try {
        const { user_id } = await getUserFromClerk(req);

        const resumes = await sql`
            SELECT id, title, file_url, mimetype, last_analyzed_at, created_at
            FROM resumes
            WHERE user_id = ${user_id}
            ORDER BY created_at DESC
        `;

        return res.status(200).json({ resumes });
    } catch (error) {
        console.error("Fetch resumes error:", error);
        return res.status(500).json({ message: "Could not fetch resumes" });
    }
};

// ── GET /api/resumes/:id ──────────────────────────────────────────────────────
export const getResumeById = async (req, res) => {
    try {
        const { user_id } = await getUserFromClerk(req);

        const [resume] = await sql`
            SELECT * FROM resumes
            WHERE id = ${req.params.id} AND user_id = ${user_id}
        `;
        if (!resume) return res.status(404).json({ message: "Resume not found" });

        return res.status(200).json({ resume });
    } catch (error) {
        console.error("Get resume error:", error);
        return res.status(500).json({ message: "Could not get resume" });
    }
};

// ── DELETE /api/resumes/:id ───────────────────────────────────────────────────
export const deleteResume = async (req, res) => {
    try {
        const { user_id } = await getUserFromClerk(req);

        const [resume] = await sql`
            SELECT id, cloudinary_id FROM resumes
            WHERE id = ${req.params.id} AND user_id = ${user_id}
        `;
        if (!resume) return res.status(404).json({ message: "Resume not found" });

        await cloudinary.uploader.destroy(resume.cloudinary_id, {
            resource_type: "raw",
        });

        await sql`DELETE FROM resumes WHERE id = ${resume.id}`;

        return res.status(200).json({ message: "Resume deleted successfully" });
    } catch (error) {
        console.error("Delete resume error:", error);
        return res.status(500).json({ message: "Could not delete resume" });
    }
};