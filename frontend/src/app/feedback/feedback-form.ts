import { ChangeDetectionStrategy, Component, DestroyRef, inject, input, output, signal, TemplateRef, viewChild, ViewContainerRef } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { CourseOffering } from '../course/course-offering';
import { FeedbackApi } from './feedback-api';
import { FeedbackFormLauncher } from './feedback-form-launcher';

@Component({
  selector: 'app-feedback-form',
  imports: [ReactiveFormsModule, MatButtonModule, MatDialogModule, MatFormFieldModule, MatInputModule, MatSelectModule],
  templateUrl: './feedback-form.html',
  styleUrl: './feedback-form.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FeedbackForm {
  readonly offering = input.required<CourseOffering>();
  readonly submittingChange = output<boolean>();
  readonly saved = output<void>();
  private readonly feedbackApi = inject(FeedbackApi);
  private readonly destroyRef = inject(DestroyRef);
  private readonly dialog = inject(MatDialog);
  private readonly viewContainerRef = inject(ViewContainerRef);
  private readonly launcher = inject(FeedbackFormLauncher);
  private readonly dialogTemplate = viewChild.required<TemplateRef<unknown>>('dialogTemplate');
  private dialogRef: MatDialogRef<unknown> | null = null;
  protected readonly isSubmitting = signal(false);
  protected readonly isSaved = signal(false);
  protected readonly isError = signal(false);
  protected readonly ratings = [1, 2, 3, 4, 5];
  protected readonly form = new FormGroup({
    rating: new FormControl<number | null>(null, [Validators.required, Validators.min(1), Validators.max(5),
      (control) => control.value === null || Number.isInteger(control.value) ? null : { integer: true }]),
    comment: new FormControl('', { nonNullable: true, validators: [
      Validators.maxLength(2000),
      (control) => control.value.trim() ? null : { required: true },
    ] }),
  });

  constructor() {
    this.launcher.isFeedbackFormInitialized.set(true);
    this.launcher.openRequested.pipe(takeUntilDestroyed()).subscribe(() => this.open());
    this.destroyRef.onDestroy(() => {
      this.launcher.isFeedbackFormInitialized.set(false);
      this.launcher.isSubmitting.set(false);
      this.dialogRef?.close();
    });
  }

  private open(): void {
    if (this.dialogRef) return;
    this.isSaved.set(false);
    this.dialogRef = this.dialog.open(this.dialogTemplate(), {
      width: '40rem',
      maxWidth: 'calc(100vw - 2rem)',
      maxHeight: 'calc(100dvh - 2rem)',
      autoFocus: '#feedback-rating',
      ariaLabelledBy: 'feedback-form-title',
      closeOnNavigation: false,
      viewContainerRef: this.viewContainerRef,
    });
    this.dialogRef.afterClosed().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.dialogRef = null;
    });
  }

  protected close(): void {
    if (!this.isSubmitting()) {
      this.dialogRef?.close();
    }
  }

  protected submit(): void {
    if (this.isSubmitting()) return;
    this.form.markAllAsTouched();
    if (this.form.invalid) return;

    const { rating, comment } = this.form.getRawValue();
    if (rating === null) return;
    this.isError.set(false);
    this.isSaved.set(false);
    this.setSubmitting(true);
    this.feedbackApi.submitFeedback(this.offering().id, { rating, comment: comment.trim() })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.setSubmitting(false);
          this.form.reset();
          this.isSaved.set(true);
          this.dialogRef?.close();
          this.saved.emit();
        },
        error: () => {
          this.setSubmitting(false);
          this.isError.set(true);
        },
      });
  }

  private setSubmitting(isSubmitting: boolean): void {
    this.isSubmitting.set(isSubmitting);

    if (isSubmitting) {
      this.form.disable();
    } else {
      this.form.enable();
    }

    if (this.dialogRef) {
      this.dialogRef.disableClose = isSubmitting;
    }
    this.launcher.isSubmitting.set(isSubmitting);
    this.submittingChange.emit(isSubmitting);
  }
}
