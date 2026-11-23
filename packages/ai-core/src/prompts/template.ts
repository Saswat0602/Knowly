import { IPromptTemplate, PromptVariableValues } from '../interfaces/llm.interface';

export class PromptTemplate<T extends PromptVariableValues = PromptVariableValues>
  implements IPromptTemplate<T>
{
  readonly template: string;
  readonly requiredVariables: string[];

  constructor(template: string) {
    this.template = template;
    const matches = template.match(/\{\{([a-zA-Z0-9_]+)\}\}/g) ?? [];
    this.requiredVariables = Array.from(new Set(matches.map((m) => m.slice(2, -2))));
  }

  format(variables: T): string {
    let result = this.template;
    for (const variable of this.requiredVariables) {
      const val = variables[variable];
      if (val === undefined || val === null) {
        throw new Error(`Missing required prompt variable: ${variable}`);
      }
      result = result.replaceAll(`{{${variable}}}`, String(val));
    }
    return result;
  }
}

