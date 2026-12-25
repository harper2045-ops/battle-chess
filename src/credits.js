/** In-app attribution copy (mirrors key lines from CREDITS.md). */
export const CREDITS_TITLE = 'Credits'

export const CREDITS_SECTIONS = [
  {
    id: 'generated-armies',
    heading: 'The two armies — made for Battle Chess',
    body: 'The ivory and dark-steel armies, their weapons and their moves were generated for this game on a local Mac: pictures with Qwen-Image, 3D models with Pixal3D (white army) and Tencent Hunyuan3D 2.1 (black army and all weapons), skeletons with SkinTokens and moves with Kimodo, through AssetFurnace. Battle sounds and music were made with Stable Audio 3 by Stability AI.',
    links: [
      {
        label: 'Tencent Hunyuan3D 2.1',
        href: 'https://github.com/Tencent-Hunyuan/Hunyuan3D-2.1',
      },
      {
        label: 'TencentARC/Pixal3D',
        href: 'https://github.com/TencentARC/Pixal3D',
      },
    ],
    license: 'Hunyuan3D 2.1 output: Tencent Hunyuan 3D 2.1 Community License',
  },
  {
    id: 'kings-gambit',
    heading: 'King’s Gambit — piece sizing',
    body: 'The way pieces are sized and centred on the board follows King’s Gambit (medieval 3D chess) by ainan9274. Earlier builds also used its Ivory Kingdom models.',
    links: [
      {
        label: 'ainan9274/rork-medieval-3d-chess',
        href: 'https://github.com/ainan9274/rork-medieval-3d-chess',
      },
    ],
    license: 'MIT',
  },
]

export function getRequiredAttributionLines() {
  return CREDITS_SECTIONS.flatMap((section) => {
    const lines = [section.heading, section.body]
    if (section.license) lines.push(`License: ${section.license}`)
    for (const link of section.links) {
      lines.push(`${link.label}: ${link.href}`)
    }
    return lines
  })
}
