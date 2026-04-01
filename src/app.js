import express from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import authRoutes from "../routes/auth.route.js"
import resumeRoutes from "../routes/resume.route.js"
import analysesRoutes from "../routes/analyses.route.js"
import { clerkMiddleware } from "@clerk/express";
 
import "dotenv/config";

const app = express();

app.use(clerkMiddleware()); // ✅ FIRST — before everything

app.use(cors({
    origin: [process.env.CLIENT_URL, "http://localhost:5173"],
    credentials: true,
}));

app.use(express.json());
app.use(helmet({ contentSecurityPolicy: false }));
app.use(morgan("dev"));

app.use("/api/users", authRoutes);
app.use("/api/resumes", resumeRoutes);
app.use("/api/analysis", analysesRoutes);

// Log all requests
app.use((req, res, next) => {
    console.log(`📨 ${req.method} ${req.path}`); // Fixed: parentheses, not backticks
    next();
});


export default app;