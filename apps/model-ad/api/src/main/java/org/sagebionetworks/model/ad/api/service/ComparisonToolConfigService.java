package org.sagebionetworks.model.ad.api.service;

import java.util.List;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.sagebionetworks.model.ad.api.configuration.CacheNames;
import org.sagebionetworks.model.ad.api.exception.ComparisonToolConfigNotFoundException;
import org.sagebionetworks.model.ad.api.model.document.ComparisonToolConfigDocument;
import org.sagebionetworks.model.ad.api.model.dto.ComparisonToolConfigDto;
import org.sagebionetworks.model.ad.api.model.dto.ComparisonToolPageDto;
import org.sagebionetworks.model.ad.api.model.mapper.ComparisonToolConfigMapper;
import org.sagebionetworks.model.ad.api.model.repository.ComparisonToolConfigRepository;
import org.springframework.cache.annotation.CacheConfig;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.stereotype.Service;

@RequiredArgsConstructor
@Service
@Slf4j
@CacheConfig(cacheNames = CacheNames.COMPARISON_TOOL_CONFIG)
public class ComparisonToolConfigService {

  private final ComparisonToolConfigRepository repository;
  private final ComparisonToolConfigMapper comparisonToolConfigMapper;

  @Cacheable(key = "#page")
  public List<ComparisonToolConfigDto> getConfigsByPage(ComparisonToolPageDto page) {
    List<ComparisonToolConfigDocument> documents = repository.findByPage(page.getValue());
    
    if (documents == null || documents.isEmpty()) {
      throw new ComparisonToolConfigNotFoundException(page.getValue());
    }
    
    return documents.stream().map(comparisonToolConfigMapper::toDto).toList();
  }
}
