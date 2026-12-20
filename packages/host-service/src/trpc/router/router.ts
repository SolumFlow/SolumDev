import { router } from "../index";
import { agentJobsRouter } from "./agent-jobs";
import { agentRouterRouter } from "./agent-router";
import { agentToolingRouter } from "./agent-tooling";
import { agentsRouter } from "./agents";
import { attachmentsRouter } from "./attachments";
import { browserRouter } from "./browser/browser";
import { checkQueueRouter } from "./check-queue";
import { configRouter } from "./config";
import { filesystemRouter } from "./filesystem";
import { gitRouter } from "./git";
import { githubRouter } from "./github";
import { healthRouter } from "./health";
import { hostRouter } from "./host";
import { issuesRouter } from "./issues";
import { linkPreviewRouter } from "./link-preview";
import { mobileRouter } from "./mobile";
import { notificationsRouter } from "./notifications";
import { pageWatchRouter } from "./page-watch";
import { panesRouter } from "./panes";
import { planMarksRouter } from "./plan-marks";
import { planProgressRouter } from "./plan-progress";
import { plannerRouter } from "./planner";
import { portsRouter } from "./ports";
import { projectRouter } from "./project";
import { proposalsRouter } from "./proposals";
import { pullRequestsRouter } from "./pull-requests";
import { sandboxRouter } from "./sandbox";
import { sessionActionsRouter } from "./session-actions";
import { sessionProgressRouter } from "./session-progress";
import { sessionQuestionsRouter } from "./session-questions";
import { sessionReportsRouter } from "./session-reports";
import { sessionStatusRouter } from "./session-status";
import { sessionsRouter } from "./sessions";
import { settingsRouter } from "./settings";
import { systemRouter } from "./system";
import { tagFoldersRouter } from "./tag-folders";
import { teleportRouter } from "./teleport";
import { terminalRouter } from "./terminal";
import { terminalAgentsRouter } from "./terminal-agents";
import { usageRouter } from "./usage";
import { voormanBoardRouter } from "./voorman-board";
import { workspaceRouter } from "./workspace";
import { workspaceCleanupRouter } from "./workspace-cleanup";
import { workspaceCreationRouter } from "./workspace-creation";
import { workspacesRouter } from "./workspaces";

export const appRouter = router({
	agents: agentsRouter,
	agentJobs: agentJobsRouter,
	agentRouter: agentRouterRouter,
	sessions: sessionsRouter,
	sessionStatus: sessionStatusRouter,
	sessionProgress: sessionProgressRouter,
	voormanBoard: voormanBoardRouter,
	planner: plannerRouter,
	sessionQuestions: sessionQuestionsRouter,
	sessionActions: sessionActionsRouter,
	proposals: proposalsRouter,
	planProgress: planProgressRouter,
	planMarks: planMarksRouter,
	checkQueue: checkQueueRouter,
	sessionReports: sessionReportsRouter,
	agentTooling: agentToolingRouter,
	attachments: attachmentsRouter,
	browser: browserRouter,
	health: healthRouter,
	host: hostRouter,
	config: configRouter,
	filesystem: filesystemRouter,
	git: gitRouter,
	github: githubRouter,
	issues: issuesRouter,
	linkPreview: linkPreviewRouter,
	mobile: mobileRouter,
	notifications: notificationsRouter,
	pullRequests: pullRequestsRouter,
	project: projectRouter,
	tagFolders: tagFoldersRouter,
	pageWatch: pageWatchRouter,
	panes: panesRouter,
	ports: portsRouter,
	sandbox: sandboxRouter,
	settings: settingsRouter,
	system: systemRouter,
	teleport: teleportRouter,
	terminal: terminalRouter,
	terminalAgents: terminalAgentsRouter,
	usage: usageRouter,
	workspace: workspaceRouter,
	workspaces: workspacesRouter,
	workspaceCleanup: workspaceCleanupRouter,
	workspaceCreation: workspaceCreationRouter,
});

export type AppRouter = typeof appRouter;
