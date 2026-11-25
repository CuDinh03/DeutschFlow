import { create } from "zustand";
import api from "@/lib/api";
import type { SkillExercises } from "@/lib/skillExercises";

// ── Types ──
export interface VocabItem {
  id: string;
  german: string;
  meaning: string;
  gender: string | null;
  color_code: string | null;
  gender_label: string | null;
  example_de: string;
  example_vi: string;
  speak_de: string;
  tags: string[];
  ai_speech_hints?: {
    focus_phonemes: string[];
    common_errors_vi: string[];
    ipa_target: string;
  };
}

export interface TheoryCard {
  type: string;
  title: { vi?: string; de?: string };
  content: { vi?: string; de?: string };
  tags: string[];
}

export interface Phrase {
  german: string;
  meaning: string;
  speak_de: string;
}

export interface Example {
  german: string;
  translation: string;
  note?: string;
  speak_de: string;
}

export interface WordTimestamp {
  word: string;
  start: number;
  end: number;
}

export interface NodeContent {
  title: { de: string; vi: string };
  overview: { de: string; vi: string };
  session_type: string;
  theory_cards: TheoryCard[];
  vocabulary: VocabItem[];
  phrases: Phrase[];
  examples: Example[];
  exercises: { theory_gate: unknown[]; practice: unknown[] };
  skill_exercises?: SkillExercises | null;
  reading_passage: {
    text_de: string;
    text_vi_hover: string;
    questions: unknown[];
    tap_translate_vocab_refs: string[];
  } | null;
  audio_content: {
    url: string;
    transcript_sync: WordTimestamp[];
  } | null;
  writing_prompt: {
    task_de: string;
    task_vi: string;
    bullet_points: string[];
    min_words: number;
    ai_grading_rubric?: { focus_grammar: string[]; required_vocab_tags: string[] };
  } | null;
}

export interface NodeSession {
  nodeId: number;
  titleDe: string;
  titleVi: string;
  descriptionVi: string;
  emoji: string;
  phase: string;
  cefrLevel: string;
  difficulty: number;
  xpReward: number;
  moduleNumber: number | null;
  moduleTitleVi: string | null;
  /**
   * Thời lượng ước tính (phút) — `skill_tree_nodes.estimated_minutes`, cột NULLABLE.
   * `GET /skill-tree/node/{id}/session` đã trả trường này từ lâu (SkillTreeService.getNodeSession)
   * nhưng kiểu ở đây không khai nên UI vứt đi im lặng. Nullable thật, nên chỗ hiển thị phải bỏ hẳn
   * ô khi vắng thay vì in "~0 phút".
   */
  estimatedMinutes: number | null;
  sessionType: string;
  content: NodeContent | null;
  hasContent: boolean;
  dependenciesMet: boolean;
  userStatus: string;   // "LOCKED" | "IN_PROGRESS" | "COMPLETED"
}

type ActiveView = "grammar" | "reading" | "listening" | "speaking" | "writing" | "phoneme";

interface NodeSessionState {
  session: NodeSession | null;
  loading: boolean;
  error: string | null;
  activeView: ActiveView;
  setActiveView: (v: ActiveView) => void;
  tabCompletion: Record<ActiveView, boolean>;
  tabScores: Record<ActiveView, number>;
  markTabCompleted: (tab: ActiveView, score?: number) => void;
  setTabScore: (tab: ActiveView, score: number) => void;
  /**
   * Đáp án thô của các mục chấm được, khoá theo `id` — dựng bằng `buildItemAnswers`.
   * Trang learn gửi nguyên khối này lên `POST /skill-tree/{nodeId}/submit` để MÁY CHỦ chấm
   * (QA 2026-09-02, F-22: trước đây web không gọi endpoint nào nên node có bài chấm điểm
   * không bao giờ hoàn thành trên máy chủ).
   */
  itemAnswers: Record<string, unknown>;
  /** `null` = chưa nộp lần nào; `{}` = đã nộp và node không có mục chấm được. */
  recordItemAnswers: (answers: Record<string, unknown>) => void;
  resetTabCompletion: () => void;
  fetchSession: (nodeId: number) => Promise<void>;
  reset: () => void;
}

export const useNodeSessionStore = create<NodeSessionState>((set) => ({
  session: null,
  itemAnswers: {},
  loading: false,
  error: null,
  activeView: "grammar",
  tabCompletion: {
    grammar: false,
    reading: false,
    listening: false,
    speaking: false,
    writing: false,
    phoneme: false,
  },
  tabScores: {
    grammar: 0,
    reading: 0,
    listening: 0,
    speaking: 0,
    writing: 0,
    phoneme: 0,
  },

  setActiveView: (v) => set({ activeView: v }),
  markTabCompleted: (tab, score = 100) =>
    set((state) => ({
      tabCompletion: { ...state.tabCompletion, [tab]: true },
      tabScores: { ...state.tabScores, [tab]: Math.max(state.tabScores[tab], score) },
    })),
  setTabScore: (tab, score) =>
    set((state) => ({
      tabScores: { ...state.tabScores, [tab]: score },
    })),
  recordItemAnswers: (answers) => set({ itemAnswers: answers }),
  resetTabCompletion: () =>
    set({
      itemAnswers: {},
      tabCompletion: {
        grammar: false,
        reading: false,
        listening: false,
        speaking: false,
        writing: false,
        phoneme: false,
      },
      tabScores: {
        grammar: 0,
        reading: 0,
        listening: 0,
        speaking: 0,
        writing: 0,
        phoneme: 0,
      },
    }),

  fetchSession: async (nodeId) => {
    set({
      loading: true,
      error: null,
      itemAnswers: {},
      tabCompletion: {
        grammar: false, reading: false, listening: false,
        speaking: false, writing: false, phoneme: false,
      },
      tabScores: {
        grammar: 0, reading: 0, listening: 0,
        speaking: 0, writing: 0, phoneme: 0,
      },
    });
    try {
      const { data } = await api.get<NodeSession>(`/skill-tree/node/${nodeId}/session`);
      const isCompleted = data.userStatus === "COMPLETED";
      set({
        session: data,
        loading: false,
        // If node already COMPLETED → pre-fill all tabs so user can view content freely
        ...(isCompleted ? {
          tabCompletion: {
            grammar: true, reading: true, listening: true,
            speaking: true, writing: true, phoneme: true,
          },
          tabScores: {
            grammar: 100, reading: 100, listening: 100,
            speaking: 100, writing: 100, phoneme: 100,
          },
        } : {})
      });
    } catch (e: unknown) {
      set({ error: "Không thể tải bài học.", loading: false });
    }
  },

  reset: () =>
    set({
      session: null,
      loading: false,
      error: null,
      activeView: "grammar",
      tabCompletion: {
        grammar: false,
        reading: false,
        listening: false,
        speaking: false,
        writing: false,
        phoneme: false,
      },
    }),
}));
