import { z } from 'zod'
import { DataNamespace, SupportedDatabase } from './types.js'

const datastoreTypeSchema = z.enum(SupportedDatabase)

const databaseEntrySchema = z.looseObject({
  datastoreType: datastoreTypeSchema,
})

export const schema = z.looseObject({
  [DataNamespace.root]: z.object({
    databases: z.looseObject({
      default: databaseEntrySchema,
    }),
  }),
})
