import { Controller, Get, Post, Body, Param } from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { KnowledgeBaseService } from './knowledge-base.service';
import { createKnowledgeBaseSchema, CreateKnowledgeBaseInput } from '@knowly/shared';

@ApiTags('Knowledge Bases')
@Controller('knowledge-bases')
export class KnowledgeBaseController {
  constructor(private readonly kbService: KnowledgeBaseService) {}

  @Get()
  @ApiOperation({ summary: 'List all knowledge bases for the current organization' })
  async listAll() {
    // In Milestone 1 skeleton, we use default test organization ID
    const defaultOrgId = '00000000-0000-0000-0000-000000000001';
    return this.kbService.list(defaultOrgId);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get knowledge base details by ID' })
  async getById(@Param('id') id: string) {
    return this.kbService.findById(id);
  }

  @Post()
  @ApiOperation({ summary: 'Create a new knowledge base' })
  async create(@Body() body: CreateKnowledgeBaseInput) {
    const validated = createKnowledgeBaseSchema.parse(body);
    const defaultOrgId = '00000000-0000-0000-0000-000000000001';
    return this.kbService.create(validated, defaultOrgId);
  }
}

