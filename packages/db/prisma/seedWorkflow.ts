import { PrismaClient } from '@prisma/client';
import { SYSTEM_WORKFLOW_TEMPLATES } from '../../../workflow/src/core/templates/presets';

export async function seedWorkflowTemplates(prisma: PrismaClient) {
  let count = 0;

  for (const tpl of SYSTEM_WORKFLOW_TEMPLATES) {
    await prisma.wfTemplate.upsert({
      where: { slug: tpl.slug },
      update: {
        name: tpl.name,
        description: tpl.description,
        formatType: tpl.formatType,
        scenarioType: tpl.scenarioType,
        systemPrompt: tpl.systemPrompt,
        inputSchema: tpl.inputSchema,
        outputSchema: tpl.outputSchema,
        isSystem: true,
        userId: null,
        sortOrder: tpl.sortOrder,
      },
      create: {
        slug: tpl.slug,
        userId: null,
        name: tpl.name,
        description: tpl.description,
        formatType: tpl.formatType,
        scenarioType: tpl.scenarioType,
        systemPrompt: tpl.systemPrompt,
        inputSchema: tpl.inputSchema,
        outputSchema: tpl.outputSchema,
        isSystem: true,
        sortOrder: tpl.sortOrder,
      },
    });
    count += 1;
  }

  return count;
}

const isDirectExecution =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1]?.includes('seedWorkflow');

if (isDirectExecution) {
  const prisma = new PrismaClient();
  seedWorkflowTemplates(prisma)
    .then((count) => {
      console.log(`✅ Seeded ${count} system workflow templates.`);
    })
    .catch((err) => {
      console.error('❌ Workflow template seed failed:', err);
      process.exit(1);
    })
    .finally(async () => {
      await prisma.$disconnect();
    });
}
