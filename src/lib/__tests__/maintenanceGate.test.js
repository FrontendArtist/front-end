import {
  isMaintenanceModeEnabled,
  maintenanceHoldResponse,
  shouldHoldForMaintenance,
} from '../maintenanceGate';

describe('maintenance mode', () => {
  test('stays off unless the flag is explicitly on', () => {
    expect(isMaintenanceModeEnabled({})).toBe(false);
    expect(isMaintenanceModeEnabled({ MAINTENANCE_MODE: '' })).toBe(false);
    expect(isMaintenanceModeEnabled({ MAINTENANCE_MODE: 'false' })).toBe(false);
    expect(isMaintenanceModeEnabled({ MAINTENANCE_MODE: '0' })).toBe(false);
    expect(isMaintenanceModeEnabled({ MAINTENANCE_MODE: ' true ' })).toBe(true);
    expect(isMaintenanceModeEnabled({ MAINTENANCE_MODE: '1' })).toBe(true);
    expect(isMaintenanceModeEnabled({ MAINTENANCE_MODE: 'yes' })).toBe(true);
  });

  test('holds ordinary pages and leaves the bank return path open', () => {
    expect(shouldHoldForMaintenance('/')).toBe(true);
    expect(shouldHoldForMaintenance('/cart')).toBe(true);
    expect(shouldHoldForMaintenance('/api/payment/request')).toBe(true);
    expect(shouldHoldForMaintenance('/api/payment/verify')).toBe(false);
    expect(shouldHoldForMaintenance('/api/payment/verify/')).toBe(false);
  });

  test('responds with a no-store update page only while the flag is on', () => {
    expect(maintenanceHoldResponse('/courses/x', { MAINTENANCE_MODE: 'false' })).toBeNull();

    const hold = maintenanceHoldResponse('/courses/x', { MAINTENANCE_MODE: 'true' });
    expect(hold.status).toBe(503);
    expect(hold.headers['Cache-Control']).toMatch(/no-store/);
    expect(hold.headers['Retry-After']).toBe('30');
    expect(hold.html).toContain('در حال به‌روزرسانی');
    expect(hold.html).toContain('dir="rtl"');
    expect(hold.html).toContain('/images/SITELOGO.png');
    expect(hold.html).not.toContain('MAINTENANCE_MODE');

    expect(maintenanceHoldResponse('/api/payment/verify', { MAINTENANCE_MODE: 'true' })).toBeNull();
  });
});
