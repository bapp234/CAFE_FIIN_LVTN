import { TestBed } from '@angular/core/testing';
import { describe, expect, it, beforeEach } from 'vitest';
import { PosDesktopUpdaterService } from './pos_desktop_updater.service';

describe('PosDesktopUpdaterService', () => {
  let service: PosDesktopUpdaterService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(PosDesktopUpdaterService);
  });

  it('parses valid JSON host messages and ignores malformed payloads', () => {
    const parsed = service.parseHostMessage('{"type":"info","version":"1.2.3"}');
    expect(parsed?.type).toBe('info');
    expect(parsed?.version).toBe('1.2.3');

    expect(service.parseHostMessage('{invalid-json')).toBeNull();
    expect(service.parseHostMessage(null)).toBeNull();
  });

  it('updates version, status, and progress signals from host messages', () => {
    service.handleHostMessage({
      type: 'info',
      version: '1.0.0',
      backendUrl: 'http://192.168.1.10:5107',
      repo: 'bapp234/CAFE_FIIN_LVTN',
    });

    expect(service.currentVersion()).toBe('1.0.0');
    expect(service.backendUrl()).toBe('http://192.168.1.10:5107');

    service.handleHostMessage({
      type: 'update_status',
      status: 'available',
      latestVersion: '1.0.2',
      releaseTag: 'pos-v1.0.2',
      releaseNotes: 'Sửa lỗi in hóa đơn',
      downloadSizeBytes: 52428800,
    });

    expect(service.hasUpdate()).toBe(true);
    expect(service.latestVersion()).toBe('1.0.2');
    expect(service.formatBytes(service.downloadSizeBytes())).toBe('50.0 MB');

    service.handleHostMessage({
      type: 'update_progress',
      status: 'downloading',
      progressPercent: 140,
      message: 'Đang tải...',
    });

    expect(service.progressPercent()).toBe(100);
    expect(service.isBusy()).toBe(true);
  });

  it('rejects non-http backend URLs before sending to host', () => {
    service.saveBackendUrl('ws://localhost:5107');
    expect(service.backendSavedNotice()).toContain('http://');
  });
});
