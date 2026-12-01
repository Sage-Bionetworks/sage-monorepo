package org.sagebionetworks.model.ad.api.model.repository;

import java.util.List;
import org.sagebionetworks.model.ad.api.model.document.SearchResultDocument;
import org.sagebionetworks.model.ad.api.model.dto.ModelOrganismDto;

public interface ModelSearchRepository {

  List<SearchResultDocument> searchModels(String query, List<ModelOrganismDto> organisms);
}
