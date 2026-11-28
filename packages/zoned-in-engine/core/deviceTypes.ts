export type ActivityMetric =
  | 'duration_seconds'
  | 'distance_meters'
  | 'heart_rate_bpm'
  | 'pace_seconds_per_500m'
  | 'repetitions'
  | 'calories'
  | 'notes';
export type ConnectedDevice = {
  id: string;
  name: string;
  type: 'heart_rate' | 'rowing_machine' | 'fitness_sensor' | 'other';
  connected: boolean;
  supportedMetrics: ActivityMetric[];
};

