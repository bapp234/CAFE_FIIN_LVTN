import { CommonModule } from '@angular/common';
import { Component, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { PosDesktopUpdaterService } from '../../services/pos_desktop_updater.service';

@Component({
  selector: 'app-pos-update-modal',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './pos_update_modal.html',
  styleUrl: './pos_update_modal.css',
})
export class PosUpdateModalComponent {
  readonly updater = inject(PosDesktopUpdaterService);
  readonly backendUrlDraft = signal(this.updater.backendUrl());

  constructor() {
    effect(() => {
      if (this.updater.showModal()) {
        this.backendUrlDraft.set(this.updater.backendUrl());
      }
    });
  }

  reloadPosWindow(): void {
    window.location.reload();
  }
}
