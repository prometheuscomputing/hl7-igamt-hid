import { Component, HostListener, OnDestroy, OnInit } from '@angular/core';
import { Actions, ofType } from '@ngrx/effects';
import { Action, Store } from '@ngrx/store';
import { Observable, Subscription, throwError } from 'rxjs';
import { catchError, map, mergeMap, take } from 'rxjs/operators';
import { DamAbstractEditorComponent } from 'src/app/modules/dam-framework/services/dam-editor.component';
import * as fromDam from 'src/app/modules/dam-framework/store';
import { LoadPayloadData } from 'src/app/modules/dam-framework/store';
import { EditorID } from 'src/app/modules/shared/models/editor.enum';
import { selectIgExampleMessages } from 'src/app/root-store/example-messages/example-messages.reducer';
import { MessageService } from '../../../dam-framework/services/message.service';
import {
  ACTOR_ICONS,
  ActorCapability,
  actorInitials,
  IExampleActor,
  IgExampleMessages,
} from '../../domain/example-messages.model';
import { ExampleMessagesService } from '../../services/example-messages.service';

@Component({
  selector: 'app-actors-editor',
  templateUrl: './actors-editor.component.html',
  styleUrls: ['./actors-editor.component.scss'],
})
export class ActorsEditorComponent extends DamAbstractEditorComponent implements OnInit, OnDestroy {
  doc: IgExampleMessages;
  actors: IExampleActor[] = [];
  saving = false;
  dirty = false;
  iconPickerFor: string = null;
  confirmRemove: string = null;
  nameTouched: { [id: string]: boolean } = {};
  readonly icons = ACTOR_ICONS;
  readonly capabilities: { value: ActorCapability, label: string, icon: string }[] = [
    { value: 'SENDER', label: 'Sends', icon: 'fa-upload' },
    { value: 'BOTH', label: 'Both', icon: 'fa-exchange' },
    { value: 'RECEIVER', label: 'Receives', icon: 'fa-download' },
  ];
  private sub = new Subscription();

  constructor(
    actions$: Actions,
    store: Store<any>,
    private exampleMessagesService: ExampleMessagesService,
    private messageService: MessageService,
  ) {
    super({ id: EditorID.EXAMPLE_ACTORS, title: 'Actors' }, actions$, store);
  }

  ngOnInit() {
    // Reset in the toolbar puts back what is stored.
    this.sub.add(this.actions$.pipe(ofType(fromDam.DamActionTypes.EditorReset)).subscribe(() => this.reset()));
    this.sub.add(this.store.select(selectIgExampleMessages).subscribe((doc) => {
      if (!doc || this.saving) {
        return;
      }
      this.doc = doc;
      if (this.dirty) {
        // The guide's examples changed elsewhere (a message added from the side list, for one).
        // Keep what is typed here until it is saved or reset.
        return;
      }
      this.reset();
    }));
  }

  ngOnDestroy() {
    this.sub.unsubscribe();
  }

  @HostListener('document:keydown.escape')
  onEscape() {
    this.iconPickerFor = null;
    this.confirmRemove = null;
  }

  get viewOnly(): boolean {
    return !!(this.doc && this.doc.viewOnly);
  }

  get invalid(): boolean {
    const names = this.actors.map((actor) => (actor.name || '').trim().toLowerCase());
    return names.some((name, index) => !name || names.indexOf(name) !== index);
  }

  nameError(actor: IExampleActor): string {
    const name = (actor.name || '').trim().toLowerCase();
    if (!name) {
      return 'Name is required';
    }
    return this.actors.filter((item) => (item.name || '').trim().toLowerCase() === name).length > 1
      ? 'Name is already used' : '';
  }

  showNameError(actor: IExampleActor): string {
    const error = this.nameError(actor);
    if (error === 'Name is required' && !this.nameTouched[actor.id]) {
      return '';
    }
    return error;
  }

  initials(actor: IExampleActor): string {
    return actorInitials(actor.name);
  }

  usageCount(actor: IExampleActor): number {
    return ((this.doc && this.doc.scenarios) || [])
      .filter((scenario) => scenario.leftActorId === actor.id || scenario.rightActorId === actor.id).length;
  }

  /** Tells the toolbar there is something to save, so Save and Reset light up. */
  touch() {
    this.dirty = true;
    this.editorChange({ actors: this.actors }, !this.invalid);
  }

  /** Discard under the cards: same as Reset in the toolbar, without the question. */
  discard() {
    this.store.dispatch(new fromDam.EditorReset());
  }

  /** Save under the cards: same as Save in the toolbar. */
  save() {
    if (!this.doc || this.viewOnly || this.invalid) {
      return;
    }
    this.store.dispatch(new fromDam.GlobalSave());
  }

  editorDisplayNode(): Observable<any> {
    return this.active$.pipe(take(1), map((active) => active.display));
  }

  onDeactivate(): void { }

  add() {
    const actor: IExampleActor = {
      id: 'actor-' + Date.now().toString(16),
      name: '',
      system: '',
      organization: '',
      icon: '',
      capability: 'BOTH',
    };
    this.actors = this.actors.concat(actor);
    this.touch();
  }

  toggleIconPicker(actor: IExampleActor) {
    if (this.viewOnly) {
      return;
    }
    this.iconPickerFor = this.iconPickerFor === actor.id ? null : actor.id;
  }

  setIcon(actor: IExampleActor, icon: string) {
    actor.icon = icon;
    this.iconPickerFor = null;
    this.touch();
  }

  setCapability(actor: IExampleActor, capability: ActorCapability) {
    if (this.viewOnly) {
      return;
    }
    actor.capability = capability;
    this.touch();
  }

  remove(actor: IExampleActor) {
    if (this.usageCount(actor) > 0 && this.confirmRemove !== actor.id) {
      this.confirmRemove = actor.id;
      return;
    }
    this.confirmRemove = null;
    this.actors = this.actors.filter((item) => item.id !== actor.id);
    this.touch();
  }

  reset() {
    this.actors = ((this.doc && this.doc.actors) || []).map((actor) => ({ ...actor }));
    this.dirty = false;
    this.confirmRemove = null;
    this.iconPickerFor = null;
    this.nameTouched = {};
  }

  onEditorSave(action: fromDam.EditorSave): Observable<Action> {
    const kept = this.actors.map((actor) => actor.id);
    const scenarios = (this.doc.scenarios || []).map((scenario) => {
      const leftActorId = kept.indexOf(scenario.leftActorId) >= 0 ? scenario.leftActorId : '';
      const rightActorId = kept.indexOf(scenario.rightActorId) >= 0 ? scenario.rightActorId : '';
      const steps = leftActorId && rightActorId ? scenario.steps : [];
      return { ...scenario, leftActorId, rightActorId, steps };
    });
    this.saving = true;
    return this.exampleMessagesService.saveExchange(this.doc.id, {
      actors: this.actors,
      scenarios,
    }).pipe(
      mergeMap((message) => {
        this.saving = false;
        this.dirty = false;
        const actions: Action[] = [];
        if (message && message.data) {
          actions.push(new LoadPayloadData(message.data));
        }
        actions.push(this.messageService.messageToAction(message));
        return actions;
      }),
      catchError((err) => {
        this.saving = false;
        return throwError(this.messageService.actionFromError(err));
      }),
    );
  }
}
