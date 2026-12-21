import styles from './addHouseBlock/styles.module.scss';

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
  <div className={styles.fieldGroup}>
    <label className={styles.field}>
      <span>Населений пункт</span>
      <input name="settlement" type="text" defaultValue={address?.settlement ?? ''} />
    </label>
    <label className={styles.field}>
      <span>Вулиця</span>
      <input name="street" type="text" defaultValue={address?.street ?? ''} />
    </label>
    <label className={styles.field}>
      <span>Номер будинку</span>
      <input name="houseNumber" type="text" defaultValue={address?.houseNumber ?? ''} />
    </label>
  </div>
);

export default AddressFields;
