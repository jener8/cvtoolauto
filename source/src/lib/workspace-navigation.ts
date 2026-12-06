import type { TablerIcon } from "@tabler/icons-react"
import {
  IconCertificate,
  IconCrosshair,
  IconHeart,
  IconHome,
  IconIdBadge2,
  IconLanguage,
  IconListCheck,
  IconMap2,
  IconRobot,
  IconSchool,
  IconSearch,
  IconTestPipe,
  IconTrendingUp,
  IconUserHeart,
  IconUserSearch,
} from "@tabler/icons-react"
import { isJobAgentEnabledClient } from "@/lib/agents/feature-flag"
import { isWorkspaceNavIdEnabled } from "@/lib/workspace-nav-flags"

/** Primary workspace navigation — EquitAI shell. */
export type WorkspaceNavId =
  | "careerHome"
  | "careerProfile"
  | "careerBrain"
  | "trainCvWriter"
  | "roleMatches"
  | "liveJobs"
  | "applications"
  | "recognitionPathways"
  | "workplaceGerman"
  | "bureaucracyNavigator"
  | "mentoringSupport"
  | "progress"
  | "scenarioLab"
  | "aiCoach"
  | "agents"
  | "settings"

export type WorkspaceNavGroupId =
  | "whereIAmNow"
  | "myApplications"
  | "gettingSettled"
  | "tools"

export type WorkspaceNavItem = {
  id: WorkspaceNavId
  label: string
  subtext?: string
  icon: TablerIcon
  group: WorkspaceNavGroupId
}

export const WORKSPACE_NAV_GROUPS: Array<{ id: WorkspaceNavGroupId; label: string }> = [
  { id: "whereIAmNow", label: "WHERE I AM NOW" },
  { id: "myApplications", label: "MY APPLICATIONS" },
  { id: "gettingSettled", label: "GETTING SETTLED" },
  { id: "tools", label: "TOOLS" },
]

export const WORKSPACE_NAV_ITEMS: WorkspaceNavItem[] = [
  {
    id: "careerHome",
    label: "Home",
    subtext: "Your next step",
    icon: IconHome,
    group: "whereIAmNow",
  },
  {
    id: "careerProfile",
    label: "Career Profile",
    subtext: "Prefs, direction, Automate",
    icon: IconIdBadge2,
    group: "whereIAmNow",
  },
  {
    id: "careerBrain",
    label: "My story",
    subtext: "Experience, skills, journey",
    icon: IconUserHeart,
    group: "whereIAmNow",
  },
  {
    id: "trainCvWriter",
    label: "Train my CV Writer",
    subtext: "Teach it how you write",
    icon: IconSchool,
    group: "whereIAmNow",
  },
  {
    id: "roleMatches",
    label: "Role Strategy",
    subtext: "Directions your experience opens",
    icon: IconCrosshair,
    group: "whereIAmNow",
  },
  {
    id: "liveJobs",
    label: "Discover Jobs",
    subtext: "Live vacancies for your profile",
    icon: IconSearch,
    group: "whereIAmNow",
  },
  {
    id: "applications",
    label: "My applications",
    subtext: "Track your progress",
    icon: IconListCheck,
    group: "myApplications",
  },
  {
    id: "recognitionPathways",
    label: "What qualifies you",
    subtext: "Credentials, experience, abilities",
    icon: IconCertificate,
    group: "gettingSettled",
  },
  {
    id: "workplaceGerman",
    label: "Phrase library",
    subtext: "Describe your experience",
    icon: IconLanguage,
    group: "gettingSettled",
  },
  {
    id: "bureaucracyNavigator",
    label: "Things to take care of",
    subtext: "Work permit, tax ID & more",
    icon: IconMap2,
    group: "gettingSettled",
  },
  {
    id: "mentoringSupport",
    label: "Find support",
    subtext: "Mentors, coaches, groups",
    icon: IconHeart,
    group: "gettingSettled",
  },
  {
    id: "progress",
    label: "Progress",
    subtext: "See how you're doing",
    icon: IconTrendingUp,
    group: "tools",
  },
  {
    id: "scenarioLab",
    label: "Analyse laboratory",
    subtext: "My scenario",
    icon: IconTestPipe,
    group: "tools",
  },
  {
    id: "aiCoach",
    label: "AI assistant",
    subtext: "Ask anything",
    icon: IconRobot,
    group: "tools",
  },
  {
    id: "agents",
    label: "Agents",
    subtext: "Job search & drafts",
    icon: IconUserSearch,
    group: "tools",
  },
]

/** Nav items visible for the current client flags (repositioning + agents). */
export function getVisibleWorkspaceNavItems(): WorkspaceNavItem[] {
  return WORKSPACE_NAV_ITEMS.filter((item) => {
    if (!isWorkspaceNavIdEnabled(item.id)) return false
    if (item.id === "agents" && !isJobAgentEnabledClient()) return false
    return true
  })
}

export type AppSectionView =
  | "folders"
  | "careerHome"
  | "opportunities"
  | "dashboard"
  | "careerProfile"
  | "careerBrain"
  | "trainCvWriter"
  | "roleMatches"
  | "liveJobs"
  | "statistics"
  | "scenarioLab"
  | "aiCoach"
  | "settings"
  | "recognitionPathways"
  | "workplaceGerman"
  | "mentoringSupport"
  | "bureaucracyNavigator"
  | "aiJobSearchGuide"
  | "programme"
  | "resume"
  | "coverLetter"
  | "jobCoverLetter"
  | "interviewPrep"
  | "companyInfo"
  | "contacts"
  | "jobStrategy"

const INTEGRATION_NAV_VIEWS: AppSectionView[] = [
  "recognitionPathways",
  "workplaceGerman",
  "mentoringSupport",
  "bureaucracyNavigator",
]

export function workspaceNavFromView(view: AppSectionView): WorkspaceNavId {
  switch (view) {
    case "careerHome":
      return "careerHome"
    case "opportunities":
      return "applications"
    case "dashboard":
      return "applications"
    case "careerProfile":
      return "careerProfile"
    case "careerBrain":
      return "careerBrain"
    case "trainCvWriter":
      return "trainCvWriter"
    case "roleMatches":
      return "roleMatches"
    case "liveJobs":
      return "liveJobs"
    case "statistics":
      return "progress"
    case "scenarioLab":
      return "scenarioLab"
    case "aiCoach":
      return "aiCoach"
    case "settings":
    case "programme":
      return "settings"
    case "recognitionPathways":
      return "recognitionPathways"
    case "workplaceGerman":
      return "workplaceGerman"
    case "mentoringSupport":
      return "mentoringSupport"
    case "bureaucracyNavigator":
      return "bureaucracyNavigator"
    default:
      return "applications"
  }
}

export function viewFromWorkspaceNav(id: WorkspaceNavId): AppSectionView {
  switch (id) {
    case "careerHome":
      return "careerHome"
    case "careerProfile":
      return "careerProfile"
    case "careerBrain":
      return "careerBrain"
    case "trainCvWriter":
      return "trainCvWriter"
    case "roleMatches":
      return "roleMatches"
    case "liveJobs":
      return "liveJobs"
    case "applications":
      return "dashboard"
    case "recognitionPathways":
      return "recognitionPathways"
    case "workplaceGerman":
      return "workplaceGerman"
    case "mentoringSupport":
      return "mentoringSupport"
    case "bureaucracyNavigator":
      return "bureaucracyNavigator"
    case "progress":
      return "statistics"
    case "scenarioLab":
      return "scenarioLab"
    case "aiCoach":
      return "aiCoach"
    case "agents":
      // Handled as a route push in the sidebar; keep a safe fallback.
      return "dashboard"
    case "settings":
      return "settings"
    default:
      return "dashboard"
  }
}

export function isIntegrationNavView(view: AppSectionView): boolean {
  return INTEGRATION_NAV_VIEWS.includes(view)
}
