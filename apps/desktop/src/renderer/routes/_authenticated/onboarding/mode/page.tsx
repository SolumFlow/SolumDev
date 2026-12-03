import { createFileRoute } from "@tanstack/react-router";
import { Redirect } from "renderer/components/Redirect";

export const Route = createFileRoute("/_authenticated/onboarding/mode/")({
	component: OnboardingModePage,
});

/** This build has no chat interface, so there is no mode to choose. */
function OnboardingModePage() {
	return <Redirect to="/onboarding/project" replace />;
}
