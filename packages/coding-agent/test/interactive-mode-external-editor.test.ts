import { describe, expect, it, vi } from "vitest";
import * as externalEditor from "../src/modes/interactive/external-editor.ts";
import { InteractiveMode } from "../src/modes/interactive/interactive-mode.ts";
import type { MessageEditorRequest } from "../src/modes/interactive/session-message-editor.ts";

function createContext() {
	return {
		settingsManager: { getExternalEditorCommand: () => "test-editor" },
		ui: { mode: "regular" as const, stop: vi.fn(), start: vi.fn(), requestRender: vi.fn() },
		editor: { getText: () => "draft", getExpandedText: () => "expanded draft", setText: vi.fn() },
		showStatus: vi.fn(),
	};
}

const { handleOpenExternalEditor } = InteractiveMode.prototype as unknown as {
	handleOpenExternalEditor(this: ReturnType<typeof createContext>, request?: MessageEditorRequest): Promise<void>;
};

describe("InteractiveMode external editor", () => {
	it("edits the expanded input when called without a message", async () => {
		const context = createContext();
		const launch = vi
			.spyOn(externalEditor, "editInExternalEditor")
			.mockResolvedValue({ status: "complete", content: "edited" });

		await handleOpenExternalEditor.call(context);

		expect(launch).toHaveBeenCalledWith({ command: "test-editor", content: "expanded draft" });
		expect(context.editor.setText).toHaveBeenCalledWith("edited");
	});

	it.each(["edited text", ""])("uses the saved assistant response %j as the draft", async (content) => {
		const context = createContext();
		const launch = vi
			.spyOn(externalEditor, "editInExternalEditor")
			.mockResolvedValue({ status: "complete", content });

		await handleOpenExternalEditor.call(context, { kind: "draft", text: "assistant response" });

		expect(launch).toHaveBeenCalledWith({ command: "test-editor", content: "assistant response" });
		expect(context.editor.setText).toHaveBeenCalledWith(content);
		expect(context.showStatus).not.toHaveBeenCalled();
		expect(context.ui.stop).toHaveBeenCalledOnce();
		expect(context.ui.start).toHaveBeenCalledOnce();
		expect(context.ui.requestRender).toHaveBeenCalledWith(true);
	});

	it("keeps the draft when a tree preview is saved", async () => {
		const context = createContext();
		const launch = vi
			.spyOn(externalEditor, "editInExternalEditor")
			.mockResolvedValue({ status: "complete", content: "edited" });

		await handleOpenExternalEditor.call(context, { kind: "preview", text: "tree entry" });

		expect(launch).toHaveBeenCalledWith({ command: "test-editor", content: "tree entry" });
		expect(context.editor.setText).not.toHaveBeenCalled();
		expect(context.ui.start).toHaveBeenCalledOnce();
	});

	it("reports unavailable content without suspending the terminal", async () => {
		const context = createContext();
		const launch = vi
			.spyOn(externalEditor, "editInExternalEditor")
			.mockResolvedValue({ status: "complete", content: "" });

		await handleOpenExternalEditor.call(context, { kind: "unavailable", message: "Selected entry not found" });

		expect(context.showStatus).toHaveBeenCalledWith("Selected entry not found");
		expect(context.ui.stop).not.toHaveBeenCalled();
		expect(launch).not.toHaveBeenCalled();
	});

	// #11592: keep upstream error reporting when sharing the editor with tree entries.
	it("reports editor failures and resumes the terminal without replacing the draft", async () => {
		const context = createContext();
		vi.spyOn(externalEditor, "editInExternalEditor").mockResolvedValue({
			status: "failed",
			message: "Failed to launch editor",
		});

		await handleOpenExternalEditor.call(context, { kind: "draft", text: "assistant response" });

		expect(context.showStatus).toHaveBeenCalledWith("Failed to launch editor");
		expect(context.editor.setText).not.toHaveBeenCalled();
		expect(context.ui.start).toHaveBeenCalledOnce();
		expect(context.ui.requestRender).toHaveBeenCalledWith(true);
	});

	it("resumes the terminal UI if editing throws", async () => {
		const context = createContext();
		vi.spyOn(externalEditor, "editInExternalEditor").mockRejectedValue(new Error("Cannot write temporary file"));

		await expect(handleOpenExternalEditor.call(context, { kind: "preview", text: "tree entry" })).rejects.toThrow(
			"Cannot write temporary file",
		);
		expect(context.ui.start).toHaveBeenCalledOnce();
		expect(context.ui.requestRender).toHaveBeenCalledWith(true);
	});
});
