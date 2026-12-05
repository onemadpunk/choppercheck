export interface OffshoreCheck {
  region: string;
  state: 'checking' | 'scheduled' | 'paused' | 'unavailable';
  mode: 'scout' | 'follow-up' | 'paced';
  nextSharedCheckAt: number | null;
  targetIntervalSeconds: number;
  sharedAreas: number;
  checkedAt: number;
}
