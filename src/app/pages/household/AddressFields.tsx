import styles from './page.module.scss';

export type Address = {
  settlement: string;
  street: string;
  houseNumber: string;
};

export const addressFromForm = (form: FormData): Address => ({
  settlement: String(form.get('settlement') ?? '').trim(),
  street: String(form.get('street') ?? '').trim(),
  houseNumber: String(form.get('houseNumber') ?? '').trim(),
});

const AddressFields = ({ address }: { address?: Partial<Address> }) => (
  <div className={styles.addressFields}>
    <label>
      Населений пункт
      <input name="settlement" type="text" defaultValue={address?.settlement ?? ''} />
    </label>
    <label>
      Вулиця
      <input name="street" type="text" defaultValue={address?.street ?? ''} />
    </label>
    <label>
      Номер будинку
      <input name="houseNumber" type="text" defaultValue={address?.houseNumber ?? ''} />
    </label>
  </div>
);

export default AddressFields;
