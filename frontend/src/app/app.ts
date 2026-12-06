import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { RouterOutlet } from '@angular/router';
import { FeedbackFormLauncher } from './feedback/feedback-form-launcher';

@Component({
  imports: [RouterOutlet, MatButtonModule],
  selector: 'app-root',
  styleUrl: './app.scss',
  templateUrl: './app.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App {
  protected readonly feedbackFormLauncher = inject(FeedbackFormLauncher);
}
