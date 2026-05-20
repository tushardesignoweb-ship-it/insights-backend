import { analyzeWithAI } from './src/services/aiService';
import dotenv from 'dotenv';
dotenv.config();

async function run() {
  try {
    const res = await analyzeWithAI([
      { name: "John", experience: "2 years", notice: "15 days", ctc: "10 LPA" }
    ]);
    console.log("SUCCESS:");
    console.log(res.detailedReport);
  } catch(e) {
    console.error("ERROR:", e);
  }
}
run();
