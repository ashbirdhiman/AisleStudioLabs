import { ComponentFixture, TestBed } from '@angular/core/testing';

import { AiStoreScene } from './ai-store-scene';

describe('AiStoreScene', () => {
  let component: AiStoreScene;
  let fixture: ComponentFixture<AiStoreScene>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AiStoreScene],
    }).compileComponents();

    fixture = TestBed.createComponent(AiStoreScene);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
