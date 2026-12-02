package org.sagebionetworks.model.ad.api.service;

import java.util.Comparator;
import java.util.List;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.sagebionetworks.model.ad.api.configuration.CacheNames;
import org.sagebionetworks.model.ad.api.model.document.TranscriptomicsIndividualDocument;
import org.sagebionetworks.model.ad.api.model.dto.ModelIdentifierTypeDto;
import org.sagebionetworks.model.ad.api.model.dto.TranscriptomicsIndividualDto;
import org.sagebionetworks.model.ad.api.model.dto.TranscriptomicsIndividualFilterQueryDto;
import org.sagebionetworks.model.ad.api.model.mapper.TranscriptomicsIndividualMapper;
import org.sagebionetworks.model.ad.api.model.repository.TranscriptomicsIndividualRepository;
import org.springframework.cache.annotation.CacheConfig;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.stereotype.Service;

@RequiredArgsConstructor
@Service
@Slf4j
@CacheConfig(cacheNames = CacheNames.TRANSCRIPTOMICS_INDIVIDUAL)
public class TranscriptomicsIndividualService {

  private final TranscriptomicsIndividualRepository repository;
  private final TranscriptomicsIndividualMapper transcriptomicsIndividualMapper;

  @Cacheable(
    key = "'transcriptomicsIndividual:' + #query.tissue + ':' + " +
    "#query.modelIdentifier + ':' + #query.modelIdentifierType + ':' + #query.ensemblGeneId"
  )
  public List<TranscriptomicsIndividualDto> getTranscriptomicsIndividual(
    TranscriptomicsIndividualFilterQueryDto query
  ) {
    String modelIdentifier = query.getModelIdentifier();
    ModelIdentifierTypeDto modelIdentifierType = query.getModelIdentifierType();
    String tissue = query.getTissue();
    String ensemblGeneId = query.getEnsemblGeneId();

    List<TranscriptomicsIndividualDocument> documents;
    if (modelIdentifierType == ModelIdentifierTypeDto.NAME) {
      documents = repository.findByEnsemblGeneIdAndNameAndTissue(
        ensemblGeneId,
        modelIdentifier,
        tissue
      );
    } else if (modelIdentifierType == ModelIdentifierTypeDto.MODEL_GROUP) {
      documents = repository.findByEnsemblGeneIdAndModelGroupAndTissue(
        ensemblGeneId,
        modelIdentifier,
        tissue
      );
    } else {
      throw new IllegalArgumentException("Invalid modelIdentifierType: " + modelIdentifierType);
    }

    return documents
      .stream()
      .sorted(Comparator.comparing(TranscriptomicsIndividualDocument::getAgeNumeric))
      .map(transcriptomicsIndividualMapper::toDto)
      .toList();
  }
}
