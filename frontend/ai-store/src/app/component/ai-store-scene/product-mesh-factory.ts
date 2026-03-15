import * as THREE from 'three';
import { ShowroomProduct } from '../../model/showroom-config.model';

interface ProductMeshOptions {
  position: { x: number; y: number; z: number };
}

export class ProductMeshFactory {
  static createProductMesh(
    productData: ShowroomProduct | undefined,
    textureLoader: THREE.TextureLoader,
    options: ProductMeshOptions,
  ): THREE.Mesh {
    const shapeType = this.getShapeType(productData);
    const geometry = this.createGeometry(shapeType);
    const material = new THREE.MeshStandardMaterial({
      color: productData?.colorHex ?? '#ffffff',
      roughness: shapeType === 'bottle' ? 0.24 : 0.34,
      metalness: shapeType === 'bottle' ? 0.28 : 0.18,
    });

    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(options.position.x, options.position.y, options.position.z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;

    if (shapeType === 'bottle') {
      mesh.scale.set(0.88, 1.08, 0.88);
    }

    if (productData?.imageUrl) {
      textureLoader.load(
        productData.imageUrl,
        (texture) => {
          texture.colorSpace = THREE.SRGBColorSpace;
          material.map = texture;
          material.color.set('#ffffff');
          material.needsUpdate = true;
        },
        undefined,
        () => {
          // Keep solid fallback color when texture loading fails.
        },
      );
    }

    return mesh;
  }

  private static createGeometry(
    shapeType: 'box' | 'bottle' | 'can' | 'pouch',
  ): THREE.BufferGeometry {
    if (shapeType === 'bottle') {
      return new THREE.CylinderGeometry(0.18, 0.22, 0.82, 24);
    }

    if (shapeType === 'can') {
      return new THREE.CylinderGeometry(0.21, 0.21, 0.74, 24);
    }

    if (shapeType === 'pouch') {
      return new THREE.BoxGeometry(0.56, 0.82, 0.22);
    }

    return new THREE.BoxGeometry(0.62, 0.82, 0.42);
  }

  private static getShapeType(
    productData: ShowroomProduct | undefined,
  ): 'box' | 'bottle' | 'can' | 'pouch' {
    const title = (productData?.title ?? '').toLowerCase();

    if (title.includes('bottle') || title.includes('serum') || title.includes('perfume')) {
      return 'bottle';
    }

    if (title.includes('can') || title.includes('jar')) {
      return 'can';
    }

    if (title.includes('pouch') || title.includes('pack') || title.includes('bag')) {
      return 'pouch';
    }

    return 'box';
  }
}
