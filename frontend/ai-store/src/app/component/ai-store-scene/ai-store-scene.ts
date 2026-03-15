import { AfterViewInit, Component, OnDestroy, inject } from '@angular/core';
import * as THREE from 'three';
import { OrbitControls } from 'three-stdlib';
import { firstValueFrom } from 'rxjs';
import {
  ShowroomConfigService,
  ShowroomRenderPlanPlacement,
  ShowroomRenderPlanResponse,
} from '../../services/showroom-config.service';
import { ProductMeshFactory } from './product-mesh-factory';
import {
  DEFAULT_SHOWROOM_CONFIG,
  ShowroomConfig,
  ShowroomProduct,
} from '../../model/showroom-config.model';

@Component({
  selector: 'app-ai-store-scene',
  imports: [],
  templateUrl: './ai-store-scene.html',
  styleUrl: './ai-store-scene.scss',
  standalone: true,
})
export class AiStoreScene implements AfterViewInit, OnDestroy {
  private readonly roomWidth = 24;
  private readonly roomDepth = 18;
  private readonly roomHeight = 7;
  private readonly initialCameraPosition = new THREE.Vector3(0, 5.8, 24);
  private readonly initialCameraTarget = new THREE.Vector3(0, 2.2, this.roomDepth / 2 - 0.2);
  private readonly backWallDisplayText = 'DISPLAY NAME HERE';
  private readonly showroomConfigService = inject(ShowroomConfigService);
  private readonly textureLoader = new THREE.TextureLoader();

  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private renderer!: THREE.WebGLRenderer;
  private controls!: OrbitControls;
  private animationFrameId: number | null = null;
  private readonly moveState = {
    forward: false,
    backward: false,
    left: false,
    right: false,
  };
  private readonly walkSpeed = 6;
  private readonly clock = new THREE.Clock();
  private readonly movement = new THREE.Vector3();
  private readonly forward = new THREE.Vector3();
  private readonly right = new THREE.Vector3();
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointer = new THREE.Vector2();
  private readonly clickableMeshes: THREE.Mesh[] = [];
  private brandPalette = [...DEFAULT_SHOWROOM_CONFIG.aiInsights.palette];
  private storeUrl = DEFAULT_SHOWROOM_CONFIG.store.url;
  private storeDisplayName = DEFAULT_SHOWROOM_CONFIG.store.name;
  private storeTagline = DEFAULT_SHOWROOM_CONFIG.aiInsights.tagline;
  private storeLogoUrl: string | undefined;
  private shelfProducts: ShowroomProduct[] = [];
  private heroTableProducts: ShowroomProduct[] = [];
  private highlightedProductIds = new Set<string>();
  private renderPlan: ShowroomRenderPlanResponse | null = null;
  private shelfProductIndex = 0;

  async ngAfterViewInit(): Promise<void> {
    const container = document.getElementById('scene');
    if (!container) {
      return;
    }

    this.textureLoader.setCrossOrigin('anonymous');

    await this.loadShowroomConfig();

    this.initializeScene(container);
    this.animate();
    window.addEventListener('resize', this.onWindowResize);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    container.addEventListener('click', this.onSceneClick);
    container.addEventListener('pointermove', this.onScenePointerMove);
  }

  ngOnDestroy(): void {
    window.removeEventListener('resize', this.onWindowResize);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);

    const container = document.getElementById('scene');
    container?.removeEventListener('click', this.onSceneClick);
    container?.removeEventListener('pointermove', this.onScenePointerMove);
    if (container) {
      container.style.cursor = 'default';
    }

    if (this.animationFrameId !== null) {
      cancelAnimationFrame(this.animationFrameId);
    }

    this.controls?.dispose();
    this.renderer?.dispose();
  }

  private initializeScene(container: HTMLElement): void {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(
      this.mixHex(this.getThemeHex(0, '#f7f4ef'), '#ffffff', 0.72),
    );
    this.clickableMeshes.length = 0;

    this.camera = this.createCamera(container);
    this.renderer = this.createRenderer(container);
    this.controls = this.createControls();

    // Build showroom shell and wall-mounted product display layout.
    this.scene.add(this.createFloor());
    this.createWalls().forEach((wall) => this.scene.add(wall));
    this.scene.add(this.createFrontWallBrandingSign());
    this.scene.add(this.createFrontEntranceGroup());
    this.createExteriorStoreModels().forEach((model) => this.scene.add(model));
    this.scene.add(this.createBackWallDisplayTextMesh());
    this.scene.add(this.createRightWallDisplayTextMesh());
    this.createBrandingPanels().forEach((panel) => this.scene.add(panel));
    this.scene.add(this.createCeiling());
    this.createCornerStatues().forEach((statue) => this.scene.add(statue));
    this.createShelvesOnWalls().forEach((shelf) => this.scene.add(shelf));
    this.scene.add(this.createHCenterTable());

    // Layered indoor lighting for realistic product presentation.
    this.addLights();
  }

  private createRenderer(container: HTMLElement): THREE.WebGLRenderer {
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;

    container.appendChild(renderer.domElement);
    return renderer;
  }

  private createCamera(container: HTMLElement): THREE.PerspectiveCamera {
    const camera = new THREE.PerspectiveCamera(
      52,
      container.clientWidth / container.clientHeight,
      0.1,
      150,
    );

    // Start from the storefront-facing angle used in the product demo view.
    camera.position.copy(this.initialCameraPosition);
    return camera;
  }

  private createControls(): OrbitControls {
    const controls = new OrbitControls(this.camera, this.renderer.domElement);
    controls.enableRotate = true;
    controls.enableZoom = true;
    controls.zoomSpeed = 1.2;
    controls.rotateSpeed = 0.9;
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.enablePan = true;
    controls.minPolarAngle = 0.2;
    controls.maxPolarAngle = Math.PI / 2 - 0.05;
    controls.minDistance = 2;
    controls.maxDistance = 36;
    controls.mouseButtons = {
      LEFT: THREE.MOUSE.ROTATE,
      MIDDLE: THREE.MOUSE.DOLLY,
      RIGHT: THREE.MOUSE.PAN,
    };
    controls.target.copy(this.initialCameraTarget);
    controls.update();
    return controls;
  }

  private createFloor(): THREE.Group {
    const floorGroup = new THREE.Group();
    const themePrimary = this.getThemeHex(0, '#f5f0e8');
    const themeSecondary = this.getThemeHex(1, '#ece7dd');
    const themeAccent = this.getThemeHex(2, '#d7c8af');
    const floorTileTexture = this.createTileTexture(
      this.mixHex(themePrimary, '#ffffff', 0.06),
      this.mixHex(themeSecondary, '#b9b1a7', 0.22),
      116,
      0.08,
    );
    const floorRoughnessTexture = this.createNoiseTexture('#d9d3ca', '#f4efe5', 0.12, 132);
    const walkwayTexture = this.createWoodTexture(
      this.mixHex(themeAccent, '#7d6752', 0.2),
      this.mixHex(themeAccent, '#f3e6d3', 0.1),
      0.09,
    );

    this.configureTexture(floorTileTexture, 5.2, 4.2);
    this.configureTexture(floorRoughnessTexture, 6, 4.8);
    this.configureTexture(walkwayTexture, 1.2, 7.8);

    // Base slab that slightly extends under the room footprint.
    const slab = new THREE.Mesh(
      new THREE.BoxGeometry(this.roomWidth + 1.2, 0.22, this.roomDepth + 1.2),
      new THREE.MeshStandardMaterial({
        color: this.mixHex(themeSecondary, '#8f8a83', 0.22),
        roughness: 0.92,
        metalness: 0.02,
      }),
    );
    slab.position.y = -0.11;
    slab.receiveShadow = true;
    floorGroup.add(slab);

    // Main showroom floor finish.
    const finish = new THREE.Mesh(
      new THREE.PlaneGeometry(this.roomWidth, this.roomDepth),
      new THREE.MeshStandardMaterial({
        color: this.mixHex(themePrimary, '#ffffff', 0.36),
        map: floorTileTexture,
        roughnessMap: floorRoughnessTexture,
        roughness: 0.7,
        metalness: 0.06,
      }),
    );
    finish.rotation.x = -Math.PI / 2;
    finish.position.y = 0.001;
    finish.receiveShadow = true;
    floorGroup.add(finish);

    // Center walkway strip for visual guidance through the interior.
    const walkway = new THREE.Mesh(
      new THREE.PlaneGeometry(3.6, this.roomDepth - 1.8),
      new THREE.MeshStandardMaterial({
        color: this.mixHex(themeAccent, '#f7f2ea', 0.24),
        map: walkwayTexture,
        roughness: 0.56,
        metalness: 0.07,
      }),
    );
    walkway.rotation.x = -Math.PI / 2;
    walkway.position.y = 0.003;
    walkway.receiveShadow = true;
    floorGroup.add(walkway);

    return floorGroup;
  }

  private createWalls(): THREE.Mesh[] {
    const wallThickness = 0.35;
    const wallMaterial = new THREE.MeshStandardMaterial({
      color: this.mixHex(this.getThemeHex(0, '#f5f0e8'), '#ffffff', 0.68),
      roughness: 0.78,
      metalness: 0.02,
    });

    const backWall = new THREE.Mesh(
      new THREE.BoxGeometry(this.roomWidth, this.roomHeight, wallThickness),
      wallMaterial,
    );
    backWall.position.set(0, this.roomHeight / 2, -this.roomDepth / 2);

    const frontZ = this.roomDepth / 2;
    const frontOpeningWidth = 12.2;
    const frontOpeningHeight = 4.2;
    const frontBottomHeight = 0.25;
    const frontTopHeight = this.roomHeight - frontOpeningHeight - frontBottomHeight;
    const frontSideWidth = (this.roomWidth - frontOpeningWidth) / 2;

    const frontBottomWall = new THREE.Mesh(
      new THREE.BoxGeometry(frontOpeningWidth, frontBottomHeight, wallThickness),
      wallMaterial,
    );
    frontBottomWall.position.set(0, frontBottomHeight / 2, frontZ);

    const frontTopWall = new THREE.Mesh(
      new THREE.BoxGeometry(frontOpeningWidth, frontTopHeight, wallThickness),
      wallMaterial,
    );
    frontTopWall.position.set(
      0,
      frontBottomHeight + frontOpeningHeight + frontTopHeight / 2,
      frontZ,
    );

    const frontLeftWall = new THREE.Mesh(
      new THREE.BoxGeometry(frontSideWidth, this.roomHeight, wallThickness),
      wallMaterial,
    );
    frontLeftWall.position.set(
      -frontOpeningWidth / 2 - frontSideWidth / 2,
      this.roomHeight / 2,
      frontZ,
    );

    const frontRightWall = new THREE.Mesh(
      new THREE.BoxGeometry(frontSideWidth, this.roomHeight, wallThickness),
      wallMaterial,
    );
    frontRightWall.position.set(
      frontOpeningWidth / 2 + frontSideWidth / 2,
      this.roomHeight / 2,
      frontZ,
    );

    const leftWall = new THREE.Mesh(
      new THREE.BoxGeometry(wallThickness, this.roomHeight, this.roomDepth),
      wallMaterial,
    );
    leftWall.position.set(-this.roomWidth / 2, this.roomHeight / 2, 0);

    const rightWall = new THREE.Mesh(
      new THREE.BoxGeometry(wallThickness, this.roomHeight, this.roomDepth),
      wallMaterial,
    );
    rightWall.position.set(this.roomWidth / 2, this.roomHeight / 2, 0);

    return [
      backWall,
      frontBottomWall,
      frontTopWall,
      frontLeftWall,
      frontRightWall,
      leftWall,
      rightWall,
    ].map((wall) => {
      wall.castShadow = true;
      wall.receiveShadow = true;
      return wall;
    });
  }

  private createCeiling(): THREE.Mesh {
    const geometry = new THREE.PlaneGeometry(this.roomWidth, this.roomDepth);
    const material = new THREE.MeshStandardMaterial({
      color: this.mixHex(this.getThemeHex(0, '#f5f0e8'), '#ffffff', 0.55),
      roughness: 0.82,
      metalness: 0,
      side: THREE.DoubleSide,
    });

    const ceiling = new THREE.Mesh(geometry, material);
    ceiling.position.y = this.roomHeight;
    ceiling.rotation.x = Math.PI / 2;
    ceiling.receiveShadow = true;
    return ceiling;
  }

  private createFrontEntranceGroup(): THREE.Group {
    const entrance = new THREE.Group();
    const frontZ = this.roomDepth / 2 + 0.2;

    const frameMaterial = new THREE.MeshStandardMaterial({
      color: this.mixHex(this.getThemeHex(1, '#d3c5b2'), '#73624f', 0.34),
      roughness: 0.35,
      metalness: 0.32,
    });

    const glassMaterial = new THREE.MeshPhysicalMaterial({
      color: '#dff1ff',
      transmission: 0.94,
      transparent: true,
      opacity: 0.18,
      roughness: 0.03,
      metalness: 0,
      clearcoat: 1,
      clearcoatRoughness: 0.03,
      depthWrite: false,
    });

    const sideGlassTint = new THREE.MeshPhysicalMaterial({
      color: '#d7ebff',
      transmission: 0.9,
      transparent: true,
      opacity: 0.16,
      roughness: 0.05,
      metalness: 0,
      clearcoat: 1,
      clearcoatRoughness: 0.04,
      depthWrite: false,
    });

    const leftDoor = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 3.85), glassMaterial);
    leftDoor.position.set(-0.8, 2.03, frontZ);
    entrance.add(leftDoor);

    const rightDoor = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 3.85), glassMaterial);
    rightDoor.position.set(0.8, 2.03, frontZ);
    entrance.add(rightDoor);

    const doorDivider = new THREE.Mesh(new THREE.BoxGeometry(0.08, 4.02, 0.08), frameMaterial);
    doorDivider.position.set(0, 2.03, frontZ);
    doorDivider.castShadow = true;
    doorDivider.receiveShadow = true;
    entrance.add(doorDivider);

    const topFrame = new THREE.Mesh(new THREE.BoxGeometry(3.95, 0.1, 0.12), frameMaterial);
    topFrame.position.set(0, 4.02, frontZ);
    topFrame.castShadow = true;
    topFrame.receiveShadow = true;
    entrance.add(topFrame);

    const leftFrame = new THREE.Mesh(new THREE.BoxGeometry(0.1, 4.06, 0.12), frameMaterial);
    leftFrame.position.set(-1.95, 2.02, frontZ);
    leftFrame.castShadow = true;
    leftFrame.receiveShadow = true;
    entrance.add(leftFrame);

    const rightFrame = new THREE.Mesh(new THREE.BoxGeometry(0.1, 4.06, 0.12), frameMaterial);
    rightFrame.position.set(1.95, 2.02, frontZ);
    rightFrame.castShadow = true;
    rightFrame.receiveShadow = true;
    entrance.add(rightFrame);

    const sidePanelWidth = 2.85;
    const sidePanelHeight = 3.75;
    const sideFrameThickness = 0.08;
    const sidePanelY = 2.03;

    const leftGlassPanel = new THREE.Mesh(
      new THREE.PlaneGeometry(sidePanelWidth, sidePanelHeight),
      sideGlassTint,
    );
    leftGlassPanel.position.set(-4.35, sidePanelY, frontZ + 0.012);
    entrance.add(leftGlassPanel);

    const rightGlassPanel = new THREE.Mesh(
      new THREE.PlaneGeometry(sidePanelWidth, sidePanelHeight),
      sideGlassTint,
    );
    rightGlassPanel.position.set(4.35, sidePanelY, frontZ + 0.012);
    entrance.add(rightGlassPanel);

    const createSidePanelFrame = (panelCenterX: number): void => {
      const verticalHeight = sidePanelHeight + sideFrameThickness;
      const horizontalWidth = sidePanelWidth + sideFrameThickness;

      const leftBar = new THREE.Mesh(
        new THREE.BoxGeometry(sideFrameThickness, verticalHeight, 0.1),
        frameMaterial,
      );
      leftBar.position.set(panelCenterX - sidePanelWidth / 2, sidePanelY, frontZ);

      const rightBar = new THREE.Mesh(
        new THREE.BoxGeometry(sideFrameThickness, verticalHeight, 0.1),
        frameMaterial,
      );
      rightBar.position.set(panelCenterX + sidePanelWidth / 2, sidePanelY, frontZ);

      const topBar = new THREE.Mesh(
        new THREE.BoxGeometry(horizontalWidth, sideFrameThickness, 0.1),
        frameMaterial,
      );
      topBar.position.set(panelCenterX, sidePanelY + sidePanelHeight / 2, frontZ);

      const bottomBar = new THREE.Mesh(
        new THREE.BoxGeometry(horizontalWidth, sideFrameThickness, 0.1),
        frameMaterial,
      );
      bottomBar.position.set(panelCenterX, sidePanelY - sidePanelHeight / 2, frontZ);

      [leftBar, rightBar, topBar, bottomBar].forEach((bar) => {
        bar.castShadow = true;
        bar.receiveShadow = true;
        entrance.add(bar);
      });
    };

    createSidePanelFrame(-4.35);
    createSidePanelFrame(4.35);

    const leftHandle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.03, 0.03, 0.72, 14),
      frameMaterial,
    );
    leftHandle.rotation.z = Math.PI / 2;
    leftHandle.position.set(-0.32, 2.03, frontZ + 0.02);
    leftHandle.castShadow = true;
    entrance.add(leftHandle);

    const rightHandle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.03, 0.03, 0.72, 14),
      frameMaterial,
    );
    rightHandle.rotation.z = Math.PI / 2;
    rightHandle.position.set(0.32, 2.03, frontZ + 0.02);
    rightHandle.castShadow = true;
    entrance.add(rightHandle);

    return entrance;
  }

  private createFrontWallBrandingSign(): THREE.Group {
    const sign = new THREE.Group();
    const frontZ = this.roomDepth / 2 + 0.22;

    const frame = new THREE.Mesh(
      new THREE.BoxGeometry(5.6, 1.8, 0.09),
      new THREE.MeshStandardMaterial({
        color: this.mixHex(this.getThemeHex(1, '#d8ccbb'), '#6a5a48', 0.32),
        roughness: 0.42,
        metalness: 0.16,
      }),
    );
    frame.position.set(0, 5.45, frontZ);
    frame.castShadow = true;
    frame.receiveShadow = true;
    sign.add(frame);

    const panelMaterial = new THREE.MeshStandardMaterial({
      map: this.createStoreLogoTexture(),
      roughness: 0.5,
      metalness: 0.04,
    });

    if (this.storeLogoUrl) {
      this.textureLoader.load(
        this.storeLogoUrl,
        (texture) => {
          texture.colorSpace = THREE.SRGBColorSpace;
          panelMaterial.map = texture;
          panelMaterial.needsUpdate = true;
        },
        undefined,
        () => {
          // Keep generated brand texture when external logo cannot be loaded.
        },
      );
    }

    const panel = new THREE.Mesh(new THREE.PlaneGeometry(5.35, 1.55), panelMaterial);
    panel.position.set(0, 5.45, frontZ + 0.05);
    sign.add(panel);

    return sign;
  }

  private createExteriorStoreModels(): THREE.Group[] {
    const exteriorModels: THREE.Group[] = [];
    const frontZ = this.roomDepth / 2 + 1.45;

    // Freestanding feature models outside the entrance.
    exteriorModels.push(this.createExteriorStandFigure(-2.55, frontZ));
    exteriorModels.push(this.createExteriorStandFigure(2.55, frontZ));

    // Wall-side feature models mounted beside the front door.
    const leftWallModel = this.createDoorSideWallModel(-2.55, this.roomDepth / 2 + 0.26, 0.11);
    const rightWallModel = this.createDoorSideWallModel(2.55, this.roomDepth / 2 + 0.26, -0.11);
    exteriorModels.push(leftWallModel, rightWallModel);

    return exteriorModels;
  }

  private createExteriorStandFigure(x: number, z: number): THREE.Group {
    const figure = new THREE.Group();
    const isLeft = x < 0;

    const pedestal = new THREE.Mesh(
      new THREE.CylinderGeometry(0.5, 0.58, 0.36, 24),
      new THREE.MeshStandardMaterial({
        color: this.mixHex(this.getThemeHex(1, '#d8c9b5'), '#7a6651', 0.3),
        roughness: 0.6,
        metalness: 0.12,
      }),
    );
    pedestal.position.y = 0.18;
    pedestal.castShadow = true;
    pedestal.receiveShadow = true;

    const body = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.2, 0.9, 8, 18),
      new THREE.MeshStandardMaterial({
        color: this.mixHex(this.getThemeHex(isLeft ? 2 : 3, '#c6b39f'), '#ffffff', 0.15),
        roughness: 0.36,
        metalness: 0.22,
      }),
    );
    body.position.y = 0.9;
    body.castShadow = true;
    body.receiveShadow = true;

    const head = new THREE.Mesh(
      new THREE.SphereGeometry(0.17, 18, 18),
      new THREE.MeshStandardMaterial({
        color: this.mixHex(this.getThemeHex(isLeft ? 3 : 2, '#d6c3aa'), '#f7f1e6', 0.2),
        roughness: 0.34,
        metalness: 0.2,
      }),
    );
    head.position.y = 1.52;
    head.castShadow = true;
    head.receiveShadow = true;

    figure.position.set(x, 0, z);
    figure.add(pedestal, body, head);
    return figure;
  }

  private createDoorSideWallModel(x: number, z: number, tiltY: number): THREE.Group {
    const wallModel = new THREE.Group();

    const frame = new THREE.Mesh(
      new THREE.BoxGeometry(1.25, 1.55, 0.08),
      new THREE.MeshStandardMaterial({
        color: this.mixHex(this.getThemeHex(1, '#d2c3af'), '#6b5946', 0.32),
        roughness: 0.46,
        metalness: 0.18,
      }),
    );
    frame.castShadow = true;
    frame.receiveShadow = true;

    const art = new THREE.Mesh(
      new THREE.PlaneGeometry(1.1, 1.4),
      new THREE.MeshStandardMaterial({
        map: this.createStoreLogoTexture(),
        roughness: 0.52,
        metalness: 0.04,
      }),
    );
    art.position.z = 0.05;
    art.castShadow = true;
    art.receiveShadow = true;
    this.makeMeshClickable(art, this.storeUrl);

    wallModel.position.set(x, 2.3, z);
    wallModel.rotation.y = tiltY;
    wallModel.add(frame, art);

    return wallModel;
  }

  private createBackWallDisplayTextMesh(): THREE.Mesh {
    const texture = this.createDisplayTextTexture(this.storeTagline);
    if (!texture) {
      return new THREE.Mesh();
    }

    const textMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(6.8, 1.45),
      new THREE.MeshBasicMaterial({
        map: texture,
        transparent: true,
        depthWrite: false,
      }),
    );

    textMesh.position.set(6.1, this.roomHeight - 1.25, -this.roomDepth / 2 + 0.24);
    return textMesh;
  }

  private createRightWallDisplayTextMesh(): THREE.Mesh {
    const texture = this.createDisplayTextTexture(this.storeTagline);
    if (!texture) {
      return new THREE.Mesh();
    }

    const textMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(6.2, 1.35),
      new THREE.MeshBasicMaterial({
        map: texture,
        transparent: true,
        depthWrite: false,
      }),
    );

    textMesh.position.set(this.roomWidth / 2 - 0.19, this.roomHeight - 1.25, 1.8);
    textMesh.rotation.y = -Math.PI / 2;
    return textMesh;
  }

  private createDisplayTextTexture(text: string): THREE.CanvasTexture | null {
    const canvas = document.createElement('canvas');
    canvas.width = 1400;
    canvas.height = 256;
    const context = canvas.getContext('2d');

    if (!context) {
      return null;
    }

    context.clearRect(0, 0, canvas.width, canvas.height);
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    let fontSize = 110;
    const maxTextWidth = canvas.width - 100;
    do {
      context.font = `700 ${fontSize}px Arial`;
      fontSize -= 4;
    } while (context.measureText(text).width > maxTextWidth && fontSize >= 52);

    context.fillStyle = this.getReadableTextColor(this.getThemeHex(0, '#f5f0e8'));
    context.fillText(text, canvas.width / 2, canvas.height / 2);

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.needsUpdate = true;
    return texture;
  }

  private createBrandingPanels(): THREE.Group[] {
    const panelSize = { width: 3.8, height: 2.1 };
    const brandingY = this.roomHeight - 1.25;

    const backPanel = this.createBrandingPanel(
      panelSize.width,
      panelSize.height,
      new THREE.Vector3(0, brandingY, -this.roomDepth / 2 + 0.45),
      0,
    );

    const leftPanel = this.createBrandingPanel(
      panelSize.width,
      panelSize.height,
      new THREE.Vector3(-this.roomWidth / 2 + 0.45, brandingY, -3.6),
      Math.PI / 2,
    );

    const rightPanel = this.createBrandingPanel(
      panelSize.width,
      panelSize.height,
      new THREE.Vector3(this.roomWidth / 2 - 0.45, brandingY, -3.6),
      -Math.PI / 2,
    );

    return [backPanel, leftPanel, rightPanel];
  }

  private createBrandingPanel(
    width: number,
    height: number,
    position: THREE.Vector3,
    rotationY: number,
  ): THREE.Group {
    const group = new THREE.Group();
    group.position.copy(position);
    group.rotation.y = rotationY;

    const frame = new THREE.Mesh(
      new THREE.BoxGeometry(width + 0.18, height + 0.18, 0.08),
      new THREE.MeshStandardMaterial({
        color: 0xc2b8aa,
        roughness: 0.45,
        metalness: 0.18,
      }),
    );
    frame.castShadow = true;
    frame.receiveShadow = true;

    const logoMaterial = new THREE.MeshStandardMaterial({
      map: this.createStoreLogoTexture(),
      roughness: 0.55,
      metalness: 0.03,
    });

    if (this.storeLogoUrl) {
      this.textureLoader.load(
        this.storeLogoUrl,
        (texture) => {
          texture.colorSpace = THREE.SRGBColorSpace;
          logoMaterial.map = texture;
          logoMaterial.needsUpdate = true;
        },
        undefined,
        () => {
          // Keep generated placeholder when logo URL is missing or blocked by CORS.
        },
      );
    }

    const logoMesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), logoMaterial);
    logoMesh.position.z = 0.045;
    logoMesh.castShadow = true;
    logoMesh.receiveShadow = true;
    this.makeMeshClickable(logoMesh, this.storeUrl);

    group.add(frame, logoMesh);
    return group;
  }

  private createStoreLogoTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 512;
    const context = canvas.getContext('2d');

    if (!context) {
      return new THREE.CanvasTexture(canvas);
    }

    const base = this.getThemeHex(0, '#f8f3ea');
    const panel = this.mixHex(this.getThemeHex(1, '#d7c8af'), '#ffffff', 0.16);
    const headingText = this.getReadableTextColor(base);
    const subText = this.mixHex(headingText, '#7a6b58', 0.45);

    context.fillStyle = base;
    context.fillRect(0, 0, canvas.width, canvas.height);

    context.fillStyle = panel;
    context.fillRect(24, 24, canvas.width - 48, canvas.height - 48);

    context.fillStyle = headingText;
    context.font = '700 72px Arial';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(this.storeDisplayName, canvas.width / 2, canvas.height / 2 - 26);

    context.fillStyle = subText;
    context.font = '500 30px Arial';
    context.fillText(this.storeTagline.toUpperCase(), canvas.width / 2, canvas.height / 2 + 38);

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.needsUpdate = true;
    return texture;
  }

  private createWallShelf(width: number, depth: number, y: number): THREE.Mesh {
    const shelfMaterial = new THREE.MeshStandardMaterial({
      color: 0x8f6f4f,
      roughness: 0.58,
      metalness: 0.14,
    });

    const shelf = new THREE.Mesh(new THREE.BoxGeometry(width, 0.14, depth), shelfMaterial);
    shelf.position.y = y;
    shelf.castShadow = true;
    shelf.receiveShadow = true;
    this.makeMeshClickable(shelf, this.storeUrl);
    return shelf;
  }

  private createShelfProduct(
    y: number,
    offsetX: number,
    offsetZ: number,
    productData: ShowroomProduct | undefined,
  ): THREE.Mesh {
    const product = ProductMeshFactory.createProductMesh(productData, this.textureLoader, {
      position: {
        x: offsetX,
        y: y + 0.1,
        z: offsetZ,
      },
    });
    const productMaterial = product.material as THREE.MeshStandardMaterial;

    if (productData?.id && this.highlightedProductIds.has(productData.id)) {
      product.scale.setScalar(1.08);
      productMaterial.emissive = new THREE.Color('#f9e7bb');
      productMaterial.emissiveIntensity = 0.22;
      productMaterial.metalness = 0.26;
    }

    this.makeMeshClickable(product, productData?.url ?? this.storeUrl);
    return product;
  }

  private makeMeshClickable(mesh: THREE.Mesh, url: string): void {
    mesh.userData['clickUrl'] = url;
    this.clickableMeshes.push(mesh);
  }

  private createShelvesOnWalls(): THREE.Group[] {
    this.shelfProductIndex = 0;
    const units: THREE.Group[] = [];
    const sideLevels = [1.2, 2.1, 3.0, 3.9];

    const leftUnit = new THREE.Group();
    leftUnit.position.set(-this.roomWidth / 2 + 0.52, 0, 0);
    sideLevels.forEach((levelY) => {
      const shelf = this.createWallShelf(0.55, 14, levelY);
      leftUnit.add(shelf);

      for (let i = -5; i <= 5; i += 2) {
        leftUnit.add(this.createShelfProduct(levelY + 0.36, 0, i, this.nextShelfProduct()));
      }
    });
    units.push(leftUnit);

    const rightUnit = new THREE.Group();
    rightUnit.position.set(this.roomWidth / 2 - 0.52, 0, 0);
    sideLevels.forEach((levelY) => {
      const shelf = this.createWallShelf(0.55, 14, levelY);
      rightUnit.add(shelf);

      for (let i = -5; i <= 5; i += 2) {
        rightUnit.add(this.createShelfProduct(levelY + 0.36, 0, i, this.nextShelfProduct()));
      }
    });
    units.push(rightUnit);

    const backUnit = new THREE.Group();
    backUnit.position.set(0, 0, -this.roomDepth / 2 + 0.52);
    const backLevels = [1.2, 2.2, 3.2];
    backLevels.forEach((levelY) => {
      const shelf = this.createWallShelf(14, 0.55, levelY);
      backUnit.add(shelf);

      for (let i = -5; i <= 5; i += 2) {
        backUnit.add(this.createShelfProduct(levelY + 0.36, i, 0, this.nextShelfProduct()));
      }
    });
    units.push(backUnit);

    return units;
  }

  private nextShelfProduct(): ShowroomProduct | undefined {
    if (this.shelfProducts.length === 0) {
      return undefined;
    }

    const product = this.shelfProducts[this.shelfProductIndex % this.shelfProducts.length];
    this.shelfProductIndex += 1;
    return product;
  }

  private createHCenterTable(): THREE.Group {
    const table = new THREE.Group();
    const woodTexture = this.createWoodTexture('#7f5d3e', '#caa37b', 0.1);
    const woodRoughness = this.createNoiseTexture('#87817a', '#d6d0c7', 0.18, 88);
    this.configureTexture(woodTexture, 1.6, 1.6);
    this.configureTexture(woodRoughness, 1.9, 1.9);

    const tableMaterial = new THREE.MeshStandardMaterial({
      color: 0xa07a56,
      map: woodTexture,
      roughnessMap: woodRoughness,
      roughness: 0.48,
      metalness: 0.08,
    });

    // H layout: two parallel bars connected by a middle cross bar.
    const tops = [
      { x: -2.5, z: 0, width: 1.3, depth: 7.2 },
      { x: 2.5, z: 0, width: 1.3, depth: 7.2 },
      { x: 0, z: 0, width: 3.9, depth: 1.3 },
    ];

    tops.forEach((part) => {
      const top = new THREE.Mesh(
        new THREE.BoxGeometry(part.width, 0.18, part.depth),
        tableMaterial,
      );
      top.position.set(part.x, 1.02, part.z);
      top.castShadow = true;
      top.receiveShadow = true;
      table.add(top);
    });

    // Supports under each bar section.
    const legGeometry = new THREE.BoxGeometry(0.2, 0.95, 0.2);
    const legPositions: Array<[number, number, number]> = [
      [-2.5, 0.5, -2.9],
      [-2.5, 0.5, 2.9],
      [2.5, 0.5, -2.9],
      [2.5, 0.5, 2.9],
      [-0.9, 0.5, 0],
      [0.9, 0.5, 0],
    ];

    legPositions.forEach(([x, y, z]) => {
      const leg = new THREE.Mesh(legGeometry, tableMaterial);
      leg.position.set(x, y, z);
      leg.castShadow = true;
      leg.receiveShadow = true;
      table.add(leg);
    });

    const heroSlots: Array<[number, number, number]> = [
      [-2.5, 1.42, -2.2],
      [-2.5, 1.42, 0],
      [-2.5, 1.42, 2.2],
      [2.5, 1.42, -2.2],
      [2.5, 1.42, 0],
      [2.5, 1.42, 2.2],
      [0, 1.42, 0],
    ];

    this.heroTableProducts.slice(0, heroSlots.length).forEach((heroProduct, index) => {
      const [x, y, z] = heroSlots[index];
      const heroMesh = this.createShelfProduct(y, x, z, heroProduct);
      heroMesh.scale.multiplyScalar(1.12);
      table.add(heroMesh);
    });

    return table;
  }

  private createCornerStatues(): THREE.Group[] {
    const statues: THREE.Group[] = [];
    const cornerPositions: Array<[number, number]> = [
      [-this.roomWidth / 2 + 1.1, -this.roomDepth / 2 + 1.15],
      [this.roomWidth / 2 - 1.1, -this.roomDepth / 2 + 1.15],
    ];

    cornerPositions.forEach(([x, z]) => {
      const statueGroup = new THREE.Group();

      const pedestal = new THREE.Mesh(
        new THREE.CylinderGeometry(0.5, 0.58, 0.42, 28),
        new THREE.MeshStandardMaterial({
          color: this.mixHex(this.getThemeHex(1, '#ded7cc'), '#b4aba1', 0.28),
          roughness: 0.68,
          metalness: 0.08,
        }),
      );
      pedestal.position.y = 0.21;
      pedestal.castShadow = true;
      pedestal.receiveShadow = true;

      const body = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.23, 0.86, 8, 20),
        new THREE.MeshStandardMaterial({
          color: this.mixHex(this.getThemeHex(2, '#c6b39f'), '#f2e8d6', 0.16),
          roughness: 0.34,
          metalness: 0.22,
        }),
      );
      body.position.y = 0.95;
      body.castShadow = true;
      body.receiveShadow = true;

      const head = new THREE.Mesh(
        new THREE.SphereGeometry(0.19, 20, 20),
        new THREE.MeshStandardMaterial({
          color: this.mixHex(this.getThemeHex(2, '#c6b39f'), '#f4ece1', 0.12),
          roughness: 0.32,
          metalness: 0.2,
        }),
      );
      head.position.y = 1.58;
      head.castShadow = true;
      head.receiveShadow = true;

      statueGroup.position.set(x, 0, z);
      statueGroup.add(pedestal, body, head);
      statues.push(statueGroup);
    });

    return statues;
  }

  private addLights(): void {
    const ambientLight = new THREE.AmbientLight(0xfff8ee, 0.72);
    this.scene.add(ambientLight);

    const hemisphereLight = new THREE.HemisphereLight(0xfffdf6, 0xd6e1ec, 0.82);
    hemisphereLight.position.set(0, this.roomHeight, 0);
    this.scene.add(hemisphereLight);

    const directionalLight = new THREE.DirectionalLight(0xffffff, 1.55);
    directionalLight.position.set(7, 14, 8);
    directionalLight.castShadow = true;
    directionalLight.shadow.mapSize.set(2048, 2048);
    directionalLight.shadow.camera.near = 0.5;
    directionalLight.shadow.camera.far = 60;
    directionalLight.shadow.camera.left = -16;
    directionalLight.shadow.camera.right = 16;
    directionalLight.shadow.camera.top = 12;
    directionalLight.shadow.camera.bottom = -12;
    this.scene.add(directionalLight);

    const spotlightTargets = [
      new THREE.Vector3(-this.roomWidth / 2 + 0.8, 2.4, -4),
      new THREE.Vector3(-this.roomWidth / 2 + 0.8, 2.4, 4),
      new THREE.Vector3(this.roomWidth / 2 - 0.8, 2.4, -4),
      new THREE.Vector3(this.roomWidth / 2 - 0.8, 2.4, 4),
      new THREE.Vector3(0, 2.8, -this.roomDepth / 2 + 0.8),
    ];

    spotlightTargets.forEach((targetPoint) => {
      const spotlight = new THREE.SpotLight(0xffffff, 1.35, 22, Math.PI / 7, 0.45, 1.1);
      spotlight.position.set(targetPoint.x, this.roomHeight - 0.5, targetPoint.z);
      spotlight.castShadow = true;
      spotlight.shadow.mapSize.set(1024, 1024);
      spotlight.shadow.bias = -0.0001;

      const target = new THREE.Object3D();
      target.position.copy(targetPoint);
      this.scene.add(target);
      spotlight.target = target;

      this.scene.add(spotlight);
    });

    this.createProductAccentLights().forEach((light) => this.scene.add(light));

    // Add ceiling fixtures with down-facing beams to light the walkway evenly.
    this.createCeilingLights().forEach((fixture) => this.scene.add(fixture));
  }

  private createProductAccentLights(): THREE.PointLight[] {
    const accentLights: THREE.PointLight[] = [];
    const placements: Array<[number, number, number, number]> = [
      [-this.roomWidth / 2 + 1.1, 2.6, -5.5, 1.3],
      [-this.roomWidth / 2 + 1.1, 2.6, 5.5, 1.3],
      [this.roomWidth / 2 - 1.1, 2.6, -5.5, 1.3],
      [this.roomWidth / 2 - 1.1, 2.6, 5.5, 1.3],
      [0, 2.8, -this.roomDepth / 2 + 1.4, 1.45],
    ];

    placements.forEach(([x, y, z, intensity], index) => {
      const accent = new THREE.PointLight(0xfff1dd, intensity, 10, 2);
      accent.position.set(x, y, z);
      accent.castShadow = index === placements.length - 1;
      if (accent.castShadow) {
        accent.shadow.mapSize.set(1024, 1024);
        accent.shadow.bias = -0.00015;
      }
      accentLights.push(accent);
    });

    return accentLights;
  }

  private createCeilingLights(): THREE.Object3D[] {
    const fixtures: THREE.Object3D[] = [];
    const stripZ = [-4.5, 0, 4.5];

    stripZ.forEach((z) => {
      const fixture = new THREE.Mesh(
        new THREE.BoxGeometry(14, 0.09, 0.45),
        new THREE.MeshStandardMaterial({
          color: 0xfffefb,
          emissive: 0xfff3d9,
          emissiveIntensity: 0.95,
          roughness: 0.22,
          metalness: 0.05,
        }),
      );
      fixture.position.set(0, this.roomHeight - 0.06, z);
      fixture.castShadow = false;
      fixture.receiveShadow = false;
      fixtures.push(fixture);

      // Use one non-shadow fill light per strip for better performance and compatibility.
      const stripFillLight = new THREE.PointLight(0xfff9ee, 1.45, 22, 2);
      stripFillLight.position.set(0, this.roomHeight - 0.3, z);
      stripFillLight.castShadow = false;
      fixtures.push(stripFillLight);
    });

    return fixtures;
  }

  private animate = (): void => {
    this.animationFrameId = requestAnimationFrame(this.animate);

    this.updateMovement();
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  };

  private updateMovement(): void {
    const delta = this.clock.getDelta();

    this.forward.set(0, 0, 0);
    this.camera.getWorldDirection(this.forward);
    this.forward.y = 0;
    this.forward.normalize();

    this.right.crossVectors(this.forward, this.camera.up).normalize();

    this.movement.set(0, 0, 0);
    if (this.moveState.forward) this.movement.add(this.forward);
    if (this.moveState.backward) this.movement.sub(this.forward);
    if (this.moveState.left) this.movement.sub(this.right);
    if (this.moveState.right) this.movement.add(this.right);

    if (this.movement.lengthSq() > 0) {
      this.movement.normalize().multiplyScalar(this.walkSpeed * delta);
      this.camera.position.add(this.movement);
      this.controls.target.add(this.movement);
    }
  }

  private onKeyDown = (event: KeyboardEvent): void => {
    if (event.code === 'KeyW' || event.code === 'ArrowUp') this.moveState.forward = true;
    if (event.code === 'KeyA' || event.code === 'ArrowLeft') this.moveState.left = true;
    if (event.code === 'KeyS' || event.code === 'ArrowDown') this.moveState.backward = true;
    if (event.code === 'KeyD' || event.code === 'ArrowRight') this.moveState.right = true;
  };

  private onKeyUp = (event: KeyboardEvent): void => {
    if (event.code === 'KeyW' || event.code === 'ArrowUp') this.moveState.forward = false;
    if (event.code === 'KeyA' || event.code === 'ArrowLeft') this.moveState.left = false;
    if (event.code === 'KeyS' || event.code === 'ArrowDown') this.moveState.backward = false;
    if (event.code === 'KeyD' || event.code === 'ArrowRight') this.moveState.right = false;
  };

  private onWindowResize = (): void => {
    const container = document.getElementById('scene');
    if (!container) {
      return;
    }

    this.camera.aspect = container.clientWidth / container.clientHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(container.clientWidth, container.clientHeight);
  };

  private onSceneClick = (event: MouseEvent): void => {
    const targetMesh = this.getIntersectedClickableMesh(event);
    if (!targetMesh) {
      return;
    }

    const url = targetMesh.userData['clickUrl'];
    if (typeof url === 'string' && url.length > 0) {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  };

  private onScenePointerMove = (event: PointerEvent): void => {
    const container = document.getElementById('scene');
    if (!container) {
      return;
    }

    const targetMesh = this.getIntersectedClickableMesh(event);
    container.style.cursor = targetMesh ? 'pointer' : 'default';
  };

  private getIntersectedClickableMesh(event: MouseEvent | PointerEvent): THREE.Mesh | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(this.pointer, this.camera);
    const intersections = this.raycaster.intersectObjects(this.clickableMeshes, false);
    if (intersections.length === 0) {
      return null;
    }

    const mesh = intersections[0].object;
    return mesh instanceof THREE.Mesh ? mesh : null;
  }

  private async loadShowroomConfig(): Promise<void> {
    try {
      const config = await firstValueFrom(this.showroomConfigService.getShowroomConfig());
      this.applyShowroomConfig(config);

      const planFromState = this.showroomConfigService.getRenderPlanSnapshot();
      if (planFromState) {
        this.applyRenderPlan(planFromState);
        return;
      }

      // Fallback: fetch a default plan when dashboard state is unavailable.
      const fetchedPlan = await firstValueFrom(
        this.showroomConfigService.fetchRenderPlan('Premium Minimal', {
          maxHeroProducts: 4,
        }),
      );
      this.applyRenderPlan(fetchedPlan);
    } catch {
      this.applyShowroomConfig(DEFAULT_SHOWROOM_CONFIG);
    }
  }

  private applyShowroomConfig(config: ShowroomConfig): void {
    const storeUrl = config.store.url?.trim();
    const storeName = config.store.name?.trim();

    this.storeUrl = storeUrl && storeUrl.length > 0 ? storeUrl : DEFAULT_SHOWROOM_CONFIG.store.url;
    this.storeDisplayName =
      storeName && storeName.length > 0 ? storeName : DEFAULT_SHOWROOM_CONFIG.store.name;
    this.storeTagline =
      config.aiInsights?.tagline?.trim() || DEFAULT_SHOWROOM_CONFIG.aiInsights.tagline;
    this.brandPalette = this.normalizePalette(config.aiInsights?.palette);
    this.storeLogoUrl = config.store.logoUrl?.trim() || undefined;
    this.shelfProducts = config.products;
    this.heroTableProducts = [];
    this.highlightedProductIds.clear();
  }

  private applyRenderPlan(plan: ShowroomRenderPlanResponse): void {
    this.renderPlan = plan;
    this.highlightedProductIds = new Set(plan.highlightProductIds ?? []);

    if (this.shelfProducts.length === 0) {
      this.heroTableProducts = [];
      return;
    }

    const productById = new Map(this.shelfProducts.map((product) => [product.id, product]));
    const heroIds = new Set(plan.heroProductIds ?? []);

    this.heroTableProducts = (plan.heroProductIds ?? [])
      .map((id) => productById.get(id))
      .filter((product): product is ShowroomProduct => !!product);

    const placements = new Map(
      (plan.placements ?? []).map((placement) => [placement.productId, placement]),
    );
    const nonHeroProducts = this.shelfProducts.filter((product) => !heroIds.has(product.id));

    nonHeroProducts.sort((left, right) => {
      const leftPlacement = placements.get(left.id);
      const rightPlacement = placements.get(right.id);

      const zoneDelta = this.getZoneOrder(leftPlacement) - this.getZoneOrder(rightPlacement);
      if (zoneDelta !== 0) {
        return zoneDelta;
      }

      const priorityDelta =
        this.getPriorityOrder(leftPlacement) - this.getPriorityOrder(rightPlacement);
      if (priorityDelta !== 0) {
        return priorityDelta;
      }

      return left.id.localeCompare(right.id);
    });

    this.shelfProducts = nonHeroProducts;
  }

  private getZoneOrder(placement: ShowroomRenderPlanPlacement | undefined): number {
    if (!placement) {
      return 99;
    }

    if (placement.zone === 'LEFT_WALL') {
      return 0;
    }

    if (placement.zone === 'RIGHT_WALL') {
      return 1;
    }

    if (placement.zone === 'BACK_WALL') {
      return 2;
    }

    return 3;
  }

  private getPriorityOrder(placement: ShowroomRenderPlanPlacement | undefined): number {
    if (!placement) {
      return 99;
    }

    if (placement.priority === 'HIGH') {
      return 0;
    }

    if (placement.priority === 'MEDIUM') {
      return 1;
    }

    return 2;
  }

  private normalizePalette(palette: string[] | undefined): string[] {
    const valid = (palette ?? []).filter((color) => /^#([0-9a-fA-F]{6})$/.test(color));
    return valid.length > 0 ? valid : [...DEFAULT_SHOWROOM_CONFIG.aiInsights.palette];
  }

  private getThemeHex(index: number, fallback: string): string {
    return this.brandPalette[index] ?? fallback;
  }

  private mixHex(baseHex: string, blendHex: string, alpha: number): string {
    const base = new THREE.Color(baseHex);
    base.lerp(new THREE.Color(blendHex), Math.max(0, Math.min(1, alpha)));
    return `#${base.getHexString()}`;
  }

  private configureTexture(texture: THREE.CanvasTexture, repeatX: number, repeatY: number): void {
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(repeatX, repeatY);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    texture.needsUpdate = true;
  }

  private createTileTexture(
    tileHex: string,
    groutHex: string,
    tileSizePx: number,
    jitter: number,
  ): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 1024;
    const context = canvas.getContext('2d');
    if (!context) {
      return new THREE.CanvasTexture(canvas);
    }

    context.fillStyle = groutHex;
    context.fillRect(0, 0, canvas.width, canvas.height);
    const tileColor = new THREE.Color(tileHex);

    for (let y = 0; y < canvas.height; y += tileSizePx) {
      for (let x = 0; x < canvas.width; x += tileSizePx) {
        const variation = (Math.random() - 0.5) * jitter;
        const shaded = tileColor.clone().offsetHSL(0, 0, variation);
        context.fillStyle = `#${shaded.getHexString()}`;
        context.fillRect(x + 2, y + 2, tileSizePx - 4, tileSizePx - 4);
      }
    }

    return new THREE.CanvasTexture(canvas);
  }

  private createWoodTexture(
    baseHex: string,
    highlightHex: string,
    grainAmount: number,
  ): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 1024;
    const context = canvas.getContext('2d');
    if (!context) {
      return new THREE.CanvasTexture(canvas);
    }

    const gradient = context.createLinearGradient(0, 0, 0, canvas.height);
    gradient.addColorStop(0, baseHex);
    gradient.addColorStop(0.5, highlightHex);
    gradient.addColorStop(1, baseHex);
    context.fillStyle = gradient;
    context.fillRect(0, 0, canvas.width, canvas.height);

    context.globalAlpha = 0.28;
    for (let i = 0; i < 240; i += 1) {
      const y = Math.random() * canvas.height;
      const wobble = Math.sin(i * 0.23) * 18;
      const thickness = 1 + Math.random() * 2;
      context.strokeStyle = i % 3 === 0 ? '#5f4229' : '#aa8562';
      context.lineWidth = thickness;
      context.beginPath();
      context.moveTo(0, y + wobble);
      context.bezierCurveTo(256, y - wobble, 768, y + wobble, canvas.width, y - wobble * 0.35);
      context.stroke();
    }
    context.globalAlpha = 1;

    const grain = this.createNoiseTexture('#000000', '#ffffff', grainAmount, 96);
    const grainCanvas = grain.image as HTMLCanvasElement;
    context.globalAlpha = 0.08;
    context.drawImage(grainCanvas, 0, 0, canvas.width, canvas.height);
    context.globalAlpha = 1;

    return new THREE.CanvasTexture(canvas);
  }

  private createNoiseTexture(
    darkHex: string,
    lightHex: string,
    noiseAmount: number,
    blockSize: number,
  ): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 1024;
    const context = canvas.getContext('2d');
    if (!context) {
      return new THREE.CanvasTexture(canvas);
    }

    const dark = new THREE.Color(darkHex);
    const light = new THREE.Color(lightHex);

    for (let y = 0; y < canvas.height; y += blockSize) {
      for (let x = 0; x < canvas.width; x += blockSize) {
        const mix = Math.random() * noiseAmount;
        const tone = dark.clone().lerp(light, mix);
        context.fillStyle = `#${tone.getHexString()}`;
        context.fillRect(x, y, blockSize, blockSize);
      }
    }

    return new THREE.CanvasTexture(canvas);
  }

  private getReadableTextColor(backgroundHex: string): string {
    const color = new THREE.Color(backgroundHex);
    const luminance = 0.2126 * color.r + 0.7152 * color.g + 0.0722 * color.b;
    return luminance > 0.62 ? '#1f1a14' : '#f8f3ea';
  }
}
