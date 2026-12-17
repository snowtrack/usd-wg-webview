import { MeshPhysicalMaterial, Texture } from "three";
import { describe, expect, it } from "vitest";
import { materialXUsesExrImages, prepareMaterialXForThree } from "../../src/viewer/materialXCompatibility";
import { setTextureChannelNode } from "../../src/viewer/TextureCache";

describe("prepareMaterialXForThree", () => {
  it("drops standard_surface coat_color because Three tints base albedo with it", () => {
    const input = `<?xml version="1.0"?>
<materialx version="1.39">
  <standard_surface name="sr" type="surfaceshader">
    <input name="base_color" type="color3" value="1, 0, 0" />
    <input name="coat" type="float" value="0.2" />
    <input name="coat_color" type="color3" value="0.1, 0.1, 0.2" />
    <input name="coat_roughness" type="float" value="0.12" />
  </standard_surface>
</materialx>`;

    const output = prepareMaterialXForThree(input);

    expect(output).toContain('name="base_color"');
    expect(output).toContain('name="coat"');
    expect(output).toContain('name="coat_roughness"');
    expect(output).not.toContain('name="coat_color"');
  });

  it("leaves coat_color outside standard_surface untouched", () => {
    const input = `<?xml version="1.0"?>
<materialx version="1.39">
  <nodegraph name="NG">
    <constant name="coat_color" type="color3">
      <input name="value" type="color3" value="0.1, 0.1, 0.2" />
    </constant>
  </nodegraph>
</materialx>`;

    expect(prepareMaterialXForThree(input)).toBe(input);
  });

});

describe("materialXUsesExrImages", () => {
  it("detects EXR image file inputs", () => {
    const input = `<materialx>
  <image name="albedo" type="color3">
    <input name="file" type="filename" value="./textures/albedo.exr" />
  </image>
</materialx>`;

    expect(materialXUsesExrImages(input)).toBe(true);
  });

  it("detects EXR image file inputs inside USDZ package paths", () => {
    const input = `<materialx>
  <image name="albedo" type="color3">
    <input name="file" type="filename" value="/package.usdz[assets/character/textures/albedo.exr]" />
  </image>
</materialx>`;

    expect(materialXUsesExrImages(input)).toBe(true);
  });

  it("ignores non-EXR image file inputs", () => {
    const input = `<materialx>
  <image name="albedo" type="color3">
    <input name="file" type="filename" value="./textures/albedo.png" />
  </image>
</materialx>`;

    expect(materialXUsesExrImages(input)).toBe(false);
  });
});

describe("setTextureChannelNode", () => {
  const record = (material: MeshPhysicalMaterial) => material as unknown as Record<string, unknown>;

  it("reads roughness from the channel the USD material names", () => {
    const material = new MeshPhysicalMaterial();
    material.roughnessMap = new Texture();

    setTextureChannelNode(material, "roughnessMap", "b");

    expect(record(material).roughnessNode).toMatchObject({
      components: "z",
      node: { isMaterialReferenceNode: true, property: "roughnessMap" },
    });
    expect(record(material).roughnessNodeChannel).toBe("b");
  });

  it("reads opacity from the alpha channel", () => {
    const material = new MeshPhysicalMaterial();
    material.alphaMap = new Texture();

    setTextureChannelNode(material, "alphaMap", "a");

    expect(record(material).opacityNode).toMatchObject({ components: "w" });
  });

  it("gives materials that differ only in channel different cache properties", () => {
    const redRoughness = new MeshPhysicalMaterial();
    const greenRoughness = new MeshPhysicalMaterial();
    redRoughness.roughnessMap = new Texture();
    greenRoughness.roughnessMap = new Texture();

    setTextureChannelNode(redRoughness, "roughnessMap", "r");
    setTextureChannelNode(greenRoughness, "roughnessMap", "g");

    expect(record(redRoughness).roughnessNodeChannel).not.toBe(record(greenRoughness).roughnessNodeChannel);
  });

  it("clears the node for an rgb output, a missing map or a colour slot", () => {
    const material = new MeshPhysicalMaterial();
    material.metalnessMap = new Texture();
    setTextureChannelNode(material, "metalnessMap", "r");

    setTextureChannelNode(material, "metalnessMap", "rgb");
    expect(record(material).metalnessNode).toBeNull();
    expect(record(material).metalnessNodeChannel).toBe("");

    setTextureChannelNode(material, "roughnessMap", "r");
    expect(record(material).roughnessNode).toBeNull();

    setTextureChannelNode(material, "map", "r");
    expect(record(material).mapNode).toBeUndefined();
  });

  it("marks the material for a rebuild only when the channel changes", () => {
    const material = new MeshPhysicalMaterial();
    material.roughnessMap = new Texture();
    setTextureChannelNode(material, "roughnessMap", "r");
    const version = material.version;

    setTextureChannelNode(material, "roughnessMap", "r");
    expect(material.version).toBe(version);

    setTextureChannelNode(material, "roughnessMap", "b");
    expect(material.version).toBe(version + 1);
  });
});
