import type { AssistantMessage, Usage } from "@earendil-works/pi-ai";
import { describe, expect, test } from "vitest";
import type { SessionEntry } from "../src/core/session-manager.ts";
import { prepareAssistantEdit, prepareTreePreview } from "../src/modes/interactive/session-message-editor.ts";

const usage: Usage = {
	input: 0,
	output: 0,
	cacheRead: 0,
	cacheWrite: 0,
	totalTokens: 0,
	cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
};

function assistantMessage(id: string, text: string): AssistantMessage {
	return {
		role: "assistant",
		content: [{ type: "text", text }],
		api: "anthropic-messages",
		provider: "anthropic",
		model: "claude-sonnet-4",
		usage,
		stopReason: "stop",
		timestamp: Date.now(),
		responseId: id,
	};
}

describe("message editor formatting", () => {
	test("gets the last assistant text without tool calls by default", () => {
		const earlier = assistantMessage("earlier", "earlier response");
		const latest: AssistantMessage = {
			...assistantMessage("latest", ""),
			content: [
				{ type: "thinking", thinking: "private reasoning" },
				{ type: "toolCall", id: "tool-1", name: "read", arguments: { path: "README.md" } },
				{ type: "text", text: "latest response" },
			],
		};

		expect(prepareAssistantEdit([earlier, latest], undefined, { includeThinking: false })).toEqual({
			kind: "draft",
			text: "latest response",
		});
		expect(prepareAssistantEdit([latest], undefined, { includeThinking: true })).toEqual({
			kind: "draft",
			text: "<thinking>\nprivate reasoning\n</thinking>\n\nlatest response",
		});
	});

	test("prefers streaming text and falls back when the stream has no visible text", () => {
		const previous = assistantMessage("earlier", "earlier response");
		const streaming = assistantMessage("streaming", "partial response");
		expect(prepareAssistantEdit([previous], streaming, { includeThinking: false })).toEqual({
			kind: "draft",
			text: "partial response",
		});
		streaming.content = [{ type: "thinking", thinking: "pending" }];
		expect(prepareAssistantEdit([previous], streaming, { includeThinking: false })).toEqual({
			kind: "draft",
			text: "earlier response",
		});
		expect(prepareAssistantEdit([], streaming, { includeThinking: false }).kind).toBe("unavailable");
	});

	test("formats selected tree entries with tool call details", () => {
		const entry: SessionEntry = {
			type: "message",
			id: "assistant-entry",
			parentId: null,
			timestamp: new Date().toISOString(),
			message: {
				...assistantMessage("with-tool", ""),
				content: [{ type: "toolCall", id: "tool-1", name: "read", arguments: { path: "README.md" } }],
			},
		};

		expect(prepareTreePreview(entry, { includeThinking: false })).toEqual({
			kind: "preview",
			text: 'Tool call: read (tool-1)\n\n```json\n{\n  "path": "README.md"\n}\n```',
		});
	});

	test("distinguishes missing entries from entries with no text", () => {
		const entry: SessionEntry = {
			type: "message",
			id: "empty",
			parentId: null,
			timestamp: new Date().toISOString(),
			message: assistantMessage("empty", ""),
		};
		expect(prepareTreePreview(undefined, { includeThinking: false })).toEqual({
			kind: "unavailable",
			message: "Selected entry not found",
		});
		expect(prepareTreePreview(entry, { includeThinking: false })).toEqual({
			kind: "unavailable",
			message: "Selected entry has no text to open in external editor",
		});
	});
});
