import { SITE } from "./site";

export const PROFILE = {
  institution: "American University of Sharjah (AUS)",
  shortInstitution: "AUS",
  location: "Dubai, UAE",
  degreeShort: "B.S. Computer Engineering",
  expectedGrad: "Expected May 2028",
  program: "B.S. Computer Engineering · Expected May 2028",
  targetRole: "Summer 2027 · COE 497 Internship",
  statusLine: "Seeking Summer 2027 Internship (COE 497)",
  internshipDetail: "Seeking 8-week Summer 2027 Internship (COE 497)",
  focusAreas: "Embedded Firmware (STM32/C) · Linux Infrastructure · Robotics",
} as const;

export const PROFILE_DETAILS = [
  { label: "Name", value: SITE.name },
  { label: "Location", value: PROFILE.location },
  { label: "University", value: PROFILE.institution },
  { label: "Degree", value: "B.S. in Computer Engineering, Expected May 2028" },
  { label: "Internship", value: "8-week Summer 2027 (COE 497)" },
] as const;

export const COMPLETED_COURSEWORK = [
  { code: "COE 221", title: "Digital Systems" },
  { code: "COE 241", title: "Microcontrollers" },
  { code: "COE 371", title: "Computer Networks I" },
  { code: "ELE 211 / ELE 241 / ELE 340", title: "Circuits & Electronics" },
  { code: "CMP 305", title: "Data Structures & Algorithms" },
  { code: "MTH 221", title: "Linear Algebra" },
  { code: "NGN 211", title: "Probability & Statistics" },
] as const;

export const UPCOMING_COURSEWORK = [
  { code: "COE 341", title: "Computer Architecture" },
  { code: "CMP 310", title: "Operating Systems" },
  { code: "ELE 320", title: "Signal Processing and Communications" },
] as const;

export const SKILL_GROUPS = [
  {
    category: "Languages",
    items: ["C", "C++", "Python", "TypeScript", "ARM Assembly", "Bash", "MATLAB"],
  },
  {
    category: "Hardware & Systems",
    items: ["STM32", "Linux", "Podman", "Git"],
  },
  {
    category: "Software, Web & Data",
    items: ["Astro", "SQLite", "NumPy", "Pandas"],
  },
  {
    category: "Coursework & Familiar",
    items: ["React", "PostgreSQL", "KiCad", "Docker"],
  },
] as const;

export const HONORS = [
  {
    title: "Academic Distinction Scholarship",
    detail: "American University of Sharjah",
  },
  {
    title: "Two-Time National 1st Place",
    detail: "UAE iCodeJr Code Battle (Grades 11 & 12)",
  },
  {
    title: "2nd Overall (out of 700+ students)",
    detail: "22nd AUS NGN110 EcoVelocity Arduino Car Challenge (Fall 2024)",
  },
] as const;
