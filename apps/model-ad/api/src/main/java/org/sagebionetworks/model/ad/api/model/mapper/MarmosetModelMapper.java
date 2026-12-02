package org.sagebionetworks.model.ad.api.model.mapper;

import java.util.List;
import lombok.RequiredArgsConstructor;
import org.sagebionetworks.model.ad.api.model.document.MarmosetModelDocument;
import org.sagebionetworks.model.ad.api.model.dto.GeneticInfoDto;
import org.sagebionetworks.model.ad.api.model.dto.MarmosetModelDto;
import org.sagebionetworks.model.ad.api.model.dto.ModelDataDto;
import org.sagebionetworks.model.ad.api.model.dto.ModelDto;
import org.sagebionetworks.model.ad.api.model.dto.ModelOrganismDto;
import org.springframework.lang.Nullable;
import org.springframework.stereotype.Component;

@Component
@RequiredArgsConstructor
public class MarmosetModelMapper {

  private final GeneticInfoMapper geneticInfoMapper;
  private final ModelDataMapper modelDataMapper;

  public ModelDto toDto(@Nullable MarmosetModelDocument document) {
    if (document == null) {
      return null;
    }

    List<GeneticInfoDto> geneticInfo = document.getGeneticInfo() == null
      ? List.of()
      : document.getGeneticInfo().stream().map(geneticInfoMapper::toDto).toList();

    List<ModelDataDto> biomarkers = document.getBiomarkers() == null
      ? List.of()
      : document.getBiomarkers().stream().map(modelDataMapper::toDto).toList();

    return new MarmosetModelDto(
      ModelOrganismDto.MARMOSET.getValue(),
      document.getName(),
      document.getModelType(),
      document.getStudySynid(),
      geneticInfo,
      biomarkers
    );
  }
}
