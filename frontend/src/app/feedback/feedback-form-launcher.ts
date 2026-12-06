import { Injectable, signal } from '@angular/core';
import { Subject } from 'rxjs';

// Connect the application header button to the selected offering's form.
@Injectable({ providedIn: 'root' })
export class FeedbackFormLauncher {
  readonly isFeedbackFormInitialized = signal(false);
  readonly isSubmitting = signal(false);
  private readonly openRequests = new Subject<void>();
  readonly openRequested = this.openRequests.asObservable();

  open(): void {
    if (this.isFeedbackFormInitialized() && !this.isSubmitting()) {
      this.openRequests.next();
    }
  }
}
