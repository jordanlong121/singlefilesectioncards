// The core Daily notes plugin's "Open today's daily note" command, handed to today's card.
import { App } from "obsidian";

const DAILY_COMMAND = "daily-notes";

interface CommandLike {
	callback?: () => unknown;
}

/** The parts of Obsidian's internal command registry used here (no public API reaches
 * another plugin's command). Everything is optional: any of it may change. */
interface CommandsLike {
	commands?: Record<string, CommandLike | undefined>;
	on?: (name: "changed", callback: () => void) => unknown;
	offref?: (ref: unknown) => void;
}

/**
 * Wraps the core command's callback while `enabled()`; the original runs whenever
 * `open()` declines by returning false. Without the command (core plugin off, or
 * internals changed) it does nothing. The core plugin's ribbon icon, mobile quick
 * action, and obsidian://daily links don't go through the command and aren't affected.
 */
export class DailyCommandRedirect {
	private patch: { command: CommandLike; original: () => unknown; wrapped: () => unknown } | null = null;
	private ref: unknown = null;
	private stopped = false;

	constructor(
		private app: App,
		private enabled: () => boolean,
		private open: () => boolean,
	) {}

	private registry(): CommandsLike | undefined {
		return (this.app as unknown as { commands?: CommandsLike }).commands;
	}

	/** Start following the registry: the core plugin's command comes and goes with its toggle. */
	start(): void {
		if (this.stopped) return; // unloaded before the layout was ready
		this.ref = this.registry()?.on?.("changed", () => this.sync()) ?? null;
		this.sync();
	}

	stop(): void {
		this.stopped = true;
		if (this.ref) this.registry()?.offref?.(this.ref);
		this.ref = null;
		this.restore();
	}

	/** Match the command to the setting. */
	sync(): void {
		if (this.stopped || !this.enabled()) {
			this.restore();
			return;
		}
		const command = this.registry()?.commands?.[DAILY_COMMAND];
		if (!command || typeof command.callback !== "function" || this.patch?.command === command) return;
		this.restore();
		const original = command.callback;
		// Checked again on each run: another plugin may have wrapped this wrapper, which
		// then outlives the setting and has to pass straight through.
		const wrapped = (): unknown => {
			if (!this.stopped && this.enabled() && this.open()) return undefined;
			return original.call(command);
		};
		command.callback = wrapped;
		this.patch = { command, original, wrapped };
	}

	private restore(): void {
		if (!this.patch) return;
		const { command, original, wrapped } = this.patch;
		// Someone else's wrapper sits on top: putting the original back would drop theirs.
		if (command.callback !== wrapped) return;
		command.callback = original;
		this.patch = null;
	}
}
