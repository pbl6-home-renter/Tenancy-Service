import { ContractEntity } from '../../../domain/entities/contract.entity';
import { ContractRoomBuildingInfo } from '../../../domain/repositories/contract-read.repository';

export interface ContractDetailResult extends ContractRoomBuildingInfo {
  contract: ContractEntity;
}
