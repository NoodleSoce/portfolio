import profileData from "./profile.json";
import { SITE } from "./site";

interface ProfileRecord {
  readonly institution: string;
  readonly shortInstitution: string;
  readonly location: string;
  readonly degreeShort: string;
  readonly degreeFull: string;
  readonly expectedGrad: string;
  readonly program: string;
  readonly targetRole: string;
  readonly internshipWindow: string;
  readonly statusLine: string;
  readonly internshipDetail: string;
  readonly focusAreas: string;
}

interface ProfileDetail {
  readonly label: string;
  readonly value: string;
}

interface CourseworkItem {
  readonly code: string;
  readonly cvCode?: string | undefined;
  readonly title: string;
}

interface SkillGroup {
  readonly category: string;
  readonly items: readonly string[];
}

interface HonorItem {
  readonly title: string;
  readonly detail: string;
}

export const PROFILE: ProfileRecord = profileData.profile;

export const PROFILE_DETAILS: readonly ProfileDetail[] = [
  { label: "Name", value: SITE.name },
  { label: "Location", value: PROFILE.location },
  { label: "University", value: PROFILE.institution },
  { label: "Degree", value: `${PROFILE.degreeFull}, ${PROFILE.expectedGrad}` },
  { label: "Internship", value: PROFILE.internshipWindow },
];

export const COMPLETED_COURSEWORK: readonly CourseworkItem[] = profileData.completedCoursework;

export const UPCOMING_COURSEWORK: readonly CourseworkItem[] = profileData.upcomingCoursework;

export const SKILL_GROUPS: readonly SkillGroup[] = profileData.skillGroups;

export const HONORS: readonly HonorItem[] = profileData.honors;
