import { sql } from "../config/db.js";
import app from "./app.js";
import "dotenv/config";

const PORT = process.env.PORT || 5000;

async function initDB(){
    console.log("🔄 Initializing database...");
    try {
         // users table
         await sql`
            CREATE TABLE IF NOT EXISTS users (
                id SERIAL PRIMARY KEY,
                clerk_id VARCHAR(255) UNIQUE NOT NULL,
                email VARCHAR(255) UNIQUE NOT NULL,
                first_name VARCHAR(255),
                last_name VARCHAR(255),
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                last_login TIMESTAMP,
                profile_pic VARCHAR(255)
            )
        `;
        console.log("✅ Users table created/verified");

        // resumes table
        await sql`
            CREATE TABLE IF NOT EXISTS resumes (
                id SERIAL PRIMARY KEY,
                user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                title VARCHAR(255) NOT NULL,
                file_url TEXT NOT NULL,
                cloudinary_id TEXT NOT NULL,
                extracted_text TEXT NOT NULL,
                mimetype TEXT,
                last_analyzed_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
        `
        console.log("✅ Resumes table created/verified")
         
        // analyses table
        await sql`
            CREATE TABLE IF NOT EXISTS analyses (
                id SERIAL PRIMARY KEY,
                resume_id INTEGER NOT NULL REFERENCES resumes(id) ON DELETE CASCADE,
                user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                job_description TEXT NOT NULL,
                match_score INTEGER NOT NULL,
                role_suitability TEXT,
                strengths JSONB DEFAULT '[]',
                missing_skills JSONB DEFAULT '[]',
                keyword_optimization JSONB DEFAULT '[]',
                suggestions JSONB DEFAULT '[]',
                red_flags JSONB DEFAULT '[]',
                analysed_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `;
        console.log("✅ Analyses table created/verified");

    } catch (error) {
        console.error("❌ Error initDB:", error);
        process.exit(1);
    }
}

initDB().then(() => {
    app.listen(PORT, () => {
        console.log(`🚀 Server is running on port ${PORT}`);
    });
});
