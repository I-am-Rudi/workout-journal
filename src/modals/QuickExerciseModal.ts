import { App, Modal, Notice, Setting } from "obsidian";
import { ExerciseDefinition, ExerciseType } from "../types";
import { EXERCISE_TYPE_LABELS } from "../utils/exerciseTypeUtils";
import {
  createActionBar,
  createButton,
  createSectionLabel,
  createTabs,
  markPluginModal,
  renderHeader,
  setActiveTab,
} from "../utils/uiKit";

/** The types offered when an exercise is created in the middle of a workout. */
const QUICK_EXERCISE_TYPES: ExerciseType[] = [
  "strength",
  "cardio",
  "reps-only",
  "duration-only",
];

export interface QuickExerciseChoice {
  name: string;
  type: ExerciseType;
  muscleGroups: string[];
}

export interface QuickExerciseOptions {
  name: string;
  /** Offered as chips; see `collectMuscleGroupOptions()`. */
  muscleGroupOptions: string[];
  /** Set when the caller accepts only one type, as a circuit does. */
  lockedType?: ExerciseType;
  /** Writes the exercise and uses it. If it throws, the window stays open. */
  onCreate: (choice: QuickExerciseChoice) => Promise<void>;
}

/**
 * Muscle groups to offer as chips: every group already used in the library,
 * then the catalog's primary muscles. Spelling differences in case collapse to
 * the first one seen, so the user's own spelling wins over the catalog's.
 */
export function collectMuscleGroupOptions(
  library: ExerciseDefinition[],
  catalogTargets: string[]
): string[] {
  const byKey = new Map<string, string>();
  const candidates = [
    ...library.flatMap((exercise) => exercise.muscleGroups ?? []),
    ...catalogTargets,
  ];
  for (const candidate of candidates) {
    const group = candidate.trim();
    const key = group.toLowerCase();
    if (group && !byKey.has(key)) byKey.set(key, group);
  }
  return [...byKey.values()].sort((a, b) =>
    a.localeCompare(b, undefined, { sensitivity: "base" })
  );
}

/**
 * Creates an exercise without leaving the workout: a name, a type and the
 * muscle groups, which is what the session, the library and the statistics
 * need. Everything else (defaults, notes, the catalog link) stays in the full
 * exercise editor.
 */
export class QuickExerciseModal extends Modal {
  private options: QuickExerciseOptions;
  private name: string;
  private type: ExerciseType;
  private selectedGroups = new Set<string>();
  private otherGroups = "";
  private saving = false;
  private createBtn: HTMLButtonElement | null = null;

  constructor(app: App, options: QuickExerciseOptions) {
    super(app);
    this.options = options;
    this.name = options.name.trim();
    this.type = options.lockedType ?? "strength";
  }

  onOpen(): void {
    const { contentEl } = this;
    contentEl.empty();
    markPluginModal(contentEl, "wj-quick-exercise-modal");
    renderHeader(contentEl, {
      title: "New exercise",
      subtitle: "Saved as a note in your exercise library",
    });

    new Setting(contentEl).setName("Name").addText((text) => {
      text.setValue(this.name).onChange((value) => {
        this.name = value.trim();
      });
      text.inputEl.addEventListener("keydown", (evt: KeyboardEvent) => {
        if (evt.key === "Enter") {
          evt.preventDefault();
          void this.submit();
        }
      });
    });

    this.renderType(contentEl);
    this.renderMuscleGroups(contentEl);

    const actions = createActionBar(contentEl);
    this.createBtn = createButton(actions, {
      label: "Create and add",
      icon: "plus",
      variant: "primary",
      onClick: () => {
        void this.submit();
      },
    });
    createButton(actions, {
      label: "Cancel",
      variant: "quiet",
      onClick: () => this.close(),
    });
  }

  onClose(): void {
    this.contentEl.empty();
  }

  /**
   * A segmented control rather than a dropdown: one tap, and all four choices
   * are visible at once. Kept out of a `Setting` row, whose buttons the plugin
   * restyles as filled form buttons.
   */
  private renderType(parent: HTMLElement): void {
    const block = parent.createDiv({ cls: "wj-quick-exercise-block" });
    createSectionLabel(block, "Type");

    const locked = this.options.lockedType;
    if (locked) {
      block.createDiv({
        cls: "wj-quick-exercise-locked",
        text: `${EXERCISE_TYPE_LABELS[locked]}, the only type that can be used here`,
      });
      return;
    }

    const tabs = createTabs(
      block,
      QUICK_EXERCISE_TYPES.map((type) => ({ id: type, label: EXERCISE_TYPE_LABELS[type] })),
      (type) => {
        this.type = type;
        sync();
      }
    );
    const sync = (): void => {
      setActiveTab(tabs, this.type);
      tabs.forEach((button, type) => button.setAttr("aria-pressed", String(type === this.type)));
    };
    sync();
  }

  private renderMuscleGroups(parent: HTMLElement): void {
    const choices = this.options.muscleGroupOptions;
    if (choices.length) {
      const block = parent.createDiv({ cls: "wj-quick-exercise-block" });
      createSectionLabel(block, "Muscle groups");
      const row = block.createDiv({ cls: "wj-chip-row wj-chip-picker" });
      for (const group of choices) {
        const chip = row.createEl("button", { text: group, cls: "wj-chip wj-chip-toggle" });
        chip.setAttr("aria-pressed", "false");
        chip.onclick = () => {
          const selected = !this.selectedGroups.has(group);
          if (selected) {
            this.selectedGroups.add(group);
          } else {
            this.selectedGroups.delete(group);
          }
          chip.toggleClass("is-selected", selected);
          chip.setAttr("aria-pressed", String(selected));
        };
      }
    }

    new Setting(parent)
      .setName(choices.length ? "Other muscle groups" : "Muscle groups")
      .setDesc(
        choices.length
          ? "For groups not listed above, separated by commas."
          : "Separated by commas, for example chest, triceps."
      )
      .addText((text) =>
        text.onChange((value) => {
          this.otherGroups = value;
        })
      );
  }

  /** The chips in list order, then the typed groups, without repeats. */
  private chosenMuscleGroups(): string[] {
    const groups = this.options.muscleGroupOptions.filter((group) =>
      this.selectedGroups.has(group)
    );
    const seen = new Set(groups.map((group) => group.toLowerCase()));
    for (const part of this.otherGroups.split(",")) {
      const group = part.trim();
      if (group && !seen.has(group.toLowerCase())) {
        seen.add(group.toLowerCase());
        groups.push(group);
      }
    }
    return groups;
  }

  private async submit(): Promise<void> {
    if (this.saving) return;
    if (!this.name) {
      new Notice("Give the exercise a name.");
      return;
    }
    this.saving = true;
    if (this.createBtn) this.createBtn.disabled = true;
    try {
      await this.options.onCreate({
        name: this.name,
        type: this.options.lockedType ?? this.type,
        muscleGroups: this.chosenMuscleGroups(),
      });
      this.close();
    } catch (error) {
      console.error("Workout Journal: could not create the exercise", error);
      new Notice("Could not create the exercise. See the console for details.");
      this.saving = false;
      if (this.createBtn) this.createBtn.disabled = false;
    }
  }
}
