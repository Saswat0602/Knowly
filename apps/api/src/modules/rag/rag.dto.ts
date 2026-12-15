import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsString,
  IsUUID,
  IsOptional,
  IsInt,
  IsNumber,
  IsBoolean,
  IsArray,
  Min,
  Max,
  MinLength,
  MaxLength,
  ValidateNested,
  IsIn,
  IsObject,
} from 'class-validator';
import { Type } from 'class-transformer';
import {
  LLMProviderType,
  UserLLMConfigDTO,
  ConversationHistoryTurn,
  RagExecutionMode,
} from '@knowly/shared';

export class ConversationTurnDto implements ConversationHistoryTurn {
  @ApiProperty({ enum: ['user', 'assistant'] })
  @IsIn(['user', 'assistant'])
  role!: 'user' | 'assistant';

  @ApiProperty()
  @IsString()
  content!: string;
}

export class UserLLMConfigDto implements UserLLMConfigDTO {
  @ApiPropertyOptional({
    description: 'LLM Provider name',
    enum: ['anthropic', 'openrouter', 'groq', 'gemini', 'openai', 'custom', 'mock'],
    example: 'groq',
  })
  @IsOptional()
  @IsIn(['anthropic', 'openrouter', 'groq', 'gemini', 'openai', 'custom', 'mock'])
  provider!: LLMProviderType;

  @ApiPropertyOptional({
    description: 'User provided API key for the selected provider',
    example: 'gsk_...',
  })
  @IsOptional()
  @IsString()
  apiKey?: string;

  @ApiPropertyOptional({
    description: 'Model identifier (e.g. llama-3.3-70b-versatile, gemini-2.0-flash)',
    example: 'llama-3.3-70b-versatile',
  })
  @IsOptional()
  @IsString()
  model?: string;

  @ApiPropertyOptional({
    description: 'Custom base URL for local/custom LLM server',
    example: 'http://localhost:11434/v1',
  })
  @IsOptional()
  @IsString()
  baseURL?: string;
}

export class RagQueryDto {
  @ApiProperty({
    description: 'Knowledge base ID to search within',
    example: '5171f793-4dde-44df-89ee-351704275439',
  })
  @IsUUID('4', { message: 'knowledgeBaseId must be a valid UUID' })
  knowledgeBaseId!: string;

  @ApiProperty({
    description: 'Natural language question or query',
    example: 'How does Knowly handle ChromaDB and pgvector?',
  })
  @IsString()
  @MinLength(1, { message: 'Query cannot be empty' })
  query!: string;

  @ApiPropertyOptional({
    description: 'Execution mode: standard RAG, autonomous multi-step agent, or deep research',
    enum: ['standard', 'agent', 'deep_research'],
    default: 'standard',
  })
  @IsOptional()
  @IsIn(['standard', 'agent', 'deep_research'])
  mode?: RagExecutionMode = 'standard';

  @ApiPropertyOptional({
    description: 'Enable durable LangGraph PostgresSaver checkpointing and HITL tool approvals',
    default: false,
  })
  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  durable?: boolean = false;

  @ApiPropertyOptional({
    description: 'Maximum Corrective RAG / tool iterations when mode=agent',
    default: 3,
    minimum: 1,
    maximum: 6,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(6)
  maxAgentSteps?: number = 3;

  @ApiPropertyOptional({
    description: 'Number of top relevant chunks to retrieve',
    default: 5,
    minimum: 1,
    maximum: 20,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(20)
  topK?: number = 5;

  @ApiPropertyOptional({
    description: 'Minimum similarity score threshold (0.0 to 1.0)',
    default: 0.0,
    minimum: 0,
    maximum: 1,
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(1)
  minScore?: number = 0.0;

  @ApiPropertyOptional({
    description: 'Whether to stream tokens via SSE',
    default: false,
  })
  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  stream?: boolean = false;

  @ApiPropertyOptional({
    description: 'Enable Hybrid Search (Semantic Vector + PostgreSQL Full-Text RRF)',
    default: true,
  })
  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  enableHybrid?: boolean = true;

  @ApiPropertyOptional({
    description: 'Enable lexical boost reranking after retrieval',
    default: true,
  })
  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  enableReranking?: boolean = true;

  @ApiPropertyOptional({
    description: 'Enable contextual query rewriting for multi-turn follow-up questions',
    default: true,
  })
  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  enableQueryRewrite?: boolean = true;

  @ApiPropertyOptional({
    description: 'Enable opt-in live web search when running mode=deep_research (requires TAVILY_API_KEY)',
    default: true,
  })
  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  enableWebSearch?: boolean = true;

  @ApiPropertyOptional({
    description: 'Existing persisted conversation ID for multi-turn memory',
  })
  @IsOptional()
  @IsUUID('4')
  conversationId?: string;

  @ApiPropertyOptional({
    description: 'Whether to persist this turn to a PostgreSQL conversation',
    default: true,
  })
  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  persistConversation?: boolean = true;

  @ApiPropertyOptional({
    description: 'Optional inline conversation history when not using conversationId',
    type: [ConversationTurnDto],
  })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ConversationTurnDto)
  history?: ConversationTurnDto[];

  @ApiPropertyOptional({
    description: 'Optional list of document IDs to scope retrieval to',
    type: [String],
  })
  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  documentIds?: string[];

  @ApiPropertyOptional({
    description: 'Dynamic user-configured LLM provider and credentials from UI',
    type: () => UserLLMConfigDto,
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => UserLLMConfigDto)
  llmConfig?: UserLLMConfigDto;
}

export class RagResumeDto {
  @IsUUID('4')
  knowledgeBaseId!: string;

  @IsString()
  @MinLength(1)
  threadId!: string;

  @IsOptional()
  @IsUUID('4')
  approvalId?: string;

  @IsOptional()
  @IsUUID('4')
  conversationId?: string;

  @IsString()
  @MinLength(1)
  query!: string;

  @Type(() => Boolean)
  @IsBoolean()
  approved!: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  feedback?: string;

  @IsOptional()
  @IsObject()
  editedArgs?: Record<string, unknown>;

  @IsOptional()
  @ValidateNested()
  @Type(() => UserLLMConfigDto)
  llmConfig?: UserLLMConfigDto;
}

