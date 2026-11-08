import env from "../../config/env.js";
import * as prisma from "./prisma.js";
import * as mock from "./mock.js";

const impl = env.MOCK_STT ? mock : prisma;
export const transcribe = (args) => impl.transcribe(args);