import type { ActivityMetric, ConnectedDevice } from "../../packages/zoned-in-engine/core/deviceTypes";
export type { ActivityMetric, ConnectedDevice } from "../../packages/zoned-in-engine/core/deviceTypes";
export type SmartToolType =
  | 'timer'
  | 'interval_timer'
  | 'reminder'
  | 'activity_tracking'
  | 'equipment'
  | 'guidance'
  | 'progress_record';

export type TimerStage = {
  label: string;
  seconds: number;
};
export type ToolSuggestion = {
  id: string;
  type: SmartToolType;
  label: string;
  reason: string;
  sourceStepIndex?: number;
  suggestedSeconds?: number;
  timerStages?: TimerStage[];
  editable: boolean;
};

export type ActivitySession = {
  id: string;
  goalId: string;
  milestoneId: string;
  actionId: string;
  status: 'ready' | 'active' | 'paused' | 'completed';
  startedAt?: string;
  endedAt?: string;
  metrics: Partial<Record<ActivityMetric, number | string>>;
};

export type SmartToolsContext = {
  goalTitle: string;
  milestoneTitle: string;
  nextMoveTitle: string;
  steps: string[];
  availableDevices: ConnectedDevice[];
};