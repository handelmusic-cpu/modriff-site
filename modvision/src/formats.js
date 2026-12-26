// Preview sizes keep each shape's proportions at a cost the preview can afford.
// Export sizes are the platform specs; 4K doubles them.
export const formats = [
  { id: 'wide', name: 'YouTube', ratio: '16:9', w: 1920, h: 1080, preview: [1280, 720], platforms: ['YouTube'] },
  { id: 'square', name: 'Square', ratio: '1:1', w: 1080, h: 1080, preview: [810, 810], platforms: ['Instagram', 'Facebook'] },
  { id: 'tall', name: 'Tall', ratio: '9:16', w: 1080, h: 1920, preview: [720, 1280], platforms: ['TikTok', 'Instagram Reels', 'YouTube Shorts'] },
  { id: 'portrait', name: 'Facebook', ratio: '4:5', w: 1080, h: 1350, preview: [810, 1012], platforms: ['Facebook'] }
];
